// The room relay continues to carry traffic if a direct connection cannot be made.
export function createOnlinePeer(host, onPacket) {
  if (!globalThis.RTCPeerConnection) return null;
  let connection, channel, signal, negotiationId, remoteSet, failureAt, closed, attempts=0;
  let gatherTimer;
  function reset() {
    clearTimeout(gatherTimer);
    channel?.close();
    connection?.close();
    channel=connection=signal=negotiationId=undefined;
    remoteSet=false;
  }
  function bind(dataChannel) {
    channel=dataChannel;
    channel.onmessage=event=>{
      try { onPacket(JSON.parse(event.data)); } catch {}
    };
  }
  function open(id) {
    reset();
    negotiationId=id;
    connection=new RTCPeerConnection({iceServers:[{urls:'stun:stun.cloudflare.com:3478'}]});
    connection.ondatachannel=event=>bind(event.channel);
    if (host) bind(connection.createDataChannel('gridiron',{ordered:false,maxRetransmits:0}));
    const opening=connection;
    opening.onicegatheringstatechange=()=>{
      if (connection===opening && opening.iceGatheringState==='complete' && opening.localDescription) publishSignal(opening);
    };
    opening.onconnectionstatechange=()=>{
      if (connection!==opening) return;
      if (['failed','disconnected'].includes(opening.connectionState)) failureAt ||= performance.now();
      else if (opening.connectionState==='connected') failureAt=0;
    };
    failureAt=0;
    return opening;
  }
  function publishSignal(peer) {
    clearTimeout(gatherTimer);
    const description=peer.localDescription;
    signal={id:negotiationId,type:description.type,sdp:description.sdp};
  }
  function finishGathering(peer) {
    if (closed || connection!==peer) return;
    if (peer.iceGatheringState==='complete') publishSignal(peer);
    else gatherTimer=setTimeout(()=>{
      if (!closed && connection===peer && !signal) publishSignal(peer);
    },2500);
  }
  async function offer() {
    attempts++;
    try {
      const peer=open(crypto.randomUUID());
      await peer.setLocalDescription(await peer.createOffer());
      finishGathering(peer);
    } catch {
      failureAt=performance.now();
    }
  }
  async function receive(next) {
    if (closed || !next || typeof next.id!=='string' || typeof next.sdp!=='string') return;
    try {
      if (host) {
        if (next.id!==negotiationId || next.type!=='answer' || remoteSet) return;
        remoteSet=true;
        await connection.setRemoteDescription(next);
      } else {
        if (next.type!=='offer' || next.id===negotiationId) return;
        const peer=open(next.id);
        await peer.setRemoteDescription(next);
        await peer.setLocalDescription(await peer.createAnswer());
        finishGathering(peer);
      }
    } catch {
      failureAt=performance.now();
    }
  }
  return {
    start() { if (host && !connection && !failureAt) void offer(); },
    get signal() {
      if (host && attempts<3 && failureAt && performance.now()-failureAt>4000) {
        failureAt=0;
        void offer();
      }
      return signal;
    },
    receive,
    send(value) {
      if (channel?.readyState!=='open' || channel.bufferedAmount>24*1024) return false;
      try {
        channel.send(JSON.stringify(value));
        return true;
      } catch {
        return false;
      }
    },
    close() { closed=true; reset(); },
  };
}
