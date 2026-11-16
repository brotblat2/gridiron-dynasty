import { createRoom, joinRoom } from './multiplayer.js';
import { createOnlinePeer } from './online-peer.js';
import { playerRunSpeed } from './sim.js';

const fields = (object, keys) => Object.fromEntries(
  keys.split(' ').filter(key => object[key] !== undefined).map(key => [key, object[key]]),
);

export function onlineSnapshot(match, paused) {
  const play = match.play;
  return {
    ...fields(match, 'sceneId phase quarter clock playClock offense yard firstDown down clockRunning conversion returning offenseId defenseId playCount message hotRoutes'),
    paused, score:{...match.score}, timeouts:{...match.timeouts},
    teamStats:{home:{...match.teamStats.home},away:{...match.teamStats.away}},
    kick: match.kick ? fields(match.kick, 'team kind stage value aim elapsed') : null,
    play: {
      ...fields(play, 'phase elapsed offense possession controlledIds specialTeams isReturn isRun yard lineOfScrimmage scrambled passWindup passThrown qbPressure lastEvent lastEventTime tackleContact routes handoff'),
      concept: {fake:Boolean(play.concept.fake)}, qb:{id:play.qb.id},
      result: play.result ? fields(play.result, 'type returnTouchdown') : null,
      ball: { ...fields(play.ball, 'x y z carrierId targetId held'), flight:play.ball.flight ? {kind:play.ball.flight.kind} : null },
      players:play.players.map(player => fields(player,'id team role name number receiverIndex x y z vx vz facing speed stamina sprintSpent action actionProgress actionTimer moveSign fakeSide contact blockContact')),
    },
  };
}

export function readOnlineSnapshot(snapshot, teams) {
  const { play: frame, ...updates } = snapshot;
  const { players } = frame;
  const attackers = players.filter(player => player.team === frame.offense);
  const defenders = players.filter(player => player.team !== frame.offense);
  return {
    ...updates, teams, userTeam:'away', multiplayer:true,
    play: {
      ...frame, userTeam:'away', controlledId:frame.controlledIds?.away,
      attackers, defenders,
      receivers:attackers.filter(player => Number.isInteger(player.receiverIndex)).sort((a,b)=>a.receiverIndex-b.receiverIndex),
    },
  };
}

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

export function onlineInputContext(match) {
  return [match.sceneId, match.phase, match.kick?.stage].join('/');
}

export function guestKickValue(kick, sinceSnapshot) {
  const period=kick.stage==='power'?2.45:1.64;
  const time=(kick.elapsed||0)+clamp(sinceSnapshot/1000,0,.18);
  return .5-.5*Math.cos(time*2*Math.PI/period);
}

export function createOnlinePlayback() {
  let drawn, authority, priorAuthority, frameAt, drawAt, scene;
  return (match, input, receivedAt, now, direct) => {
    const current=match.play;
    if (authority!==current) {
      priorAuthority=scene===match.sceneId?authority:null;
      authority=current;
      frameAt=receivedAt;
    }
    const sameScene=scene===match.sceneId && drawn?.phase===current.phase;
    const moving=sameScene && current.phase==='live' && !match.paused;
    const dt=clamp((now-(drawAt??now))/1000,0,.05);
    const age=clamp((now-(frameAt??now))/1000,0,direct ? .055 : .10);
    const frameTime=priorAuthority?current.elapsed-priorAuthority.elapsed:0;
    const players=current.players.map((player,index)=>{
      const last=drawn?.players[index];
      if (!moving || last?.id!==player.id || Math.hypot(last.x-player.x,last.z-player.z)>3.5) return player;
      const local=player.id===current.controlledId;
      const attacking=local && current.possession===match.userTeam;
      const carrying=current.ball.carrierId===player.id;
      const free=local && (player.contact||0)<.08 &&
        ['idle','run','sprint','stance','catch'].includes(player.action) &&
        (carrying || !attacking);
      let x=player.x+(player.vx||0)*age;
      let z=player.z+(player.vz||0)*age;
      let vx=player.vx||0, vz=player.vz||0;
      if (free) {
        const lead=attacking?(direct ? .07 : .155):(direct ? .035 : .075);
        const speed=playerRunSpeed(player.speed?player:{...player,speed:7},input.sprint&&!player.sprintSpent,current.isReturn);
        const ramp=Math.exp(-10.4*lead);
        const travel=(1-ramp)/10.4;
        x=player.x+vx*travel+(input.x||0)*speed*(lead-travel);
        z=player.z+vz*travel+(input.z||0)*speed*(lead-travel);
        vx=vx*ramp+(input.x||0)*speed*(1-ramp);
        vz=vz*ramp+(input.z||0)*speed*(1-ramp);
      }
      const blend=1-Math.exp(-dt*(attacking?29:17));
      const facing=free && Math.hypot(vx,vz)>.33?Math.atan2(vx,vz):player.facing;
      return {...player, x:clamp(last.x+(x-last.x)*blend,-28.2,28.2),
        z:clamp(last.z+(z-last.z)*blend,-10.3,110.3), vx, vz, facing,
        y:(last.y||0)+((player.y||0)-(last.y||0))*blend};
    });
    let ball=current.ball;
    if (moving && ball.carrierId && !ball.flight) {
      const index=current.players.findIndex(player=>player.id===ball.carrierId);
      if (index>=0) ball={...ball,x:ball.x+players[index].x-current.players[index].x,z:ball.z+players[index].z-current.players[index].z};
    } else if (moving && ball.flight && ball.flight.kind===priorAuthority?.ball.flight?.kind && frameTime>.003 && drawn.ball.flight?.kind===ball.flight.kind) {
      const blend=1-Math.exp(-dt*25);
      const extrapolate=Math.min(.8,age/frameTime);
      ball={...ball};
      for (const axis of ['x','y','z']) {
        const target=ball[axis]+(ball[axis]-priorAuthority.ball[axis])*extrapolate;
        ball[axis]=drawn.ball[axis]+(target-drawn.ball[axis])*blend;
      }
      ball.y=Math.max(.15,ball.y);
    }
    drawAt=now;
    scene=match.sceneId;
    drawn={...current,players,ball};
    return drawn;
  };
}

export function createOnlineConnection(room, callbacks) {
  const host=room.role==='host';
  let running=true, busy=false, wakePending=false, timer, status;
  let sequence=Math.max(Date.now()*1000,room.lastSeq||0,room.ack||0), inputRevision=sequence;
  let ack=0, frameNumber=0, seenFrame=0, seenInput=0;
  let events=[], input={}, snapshot, lastDirectSent=0, lastDirectReceived=-Infinity, lastExchange=0;

  function applyInput(next, commands=[]) {
    for (const event of commands) {
      if (event.seq<=ack) continue;
      callbacks.event(event);
      ack=event.seq;
    }
    if (next && (next.revision||0)>=seenInput) {
      seenInput=next.revision||0;
      callbacks.input(next);
    }
  }

  function acceptSnapshot(next) {
    if (!next || (next.frame && next.frame<=seenFrame)) return;
    seenFrame=next.frame||seenFrame;
    callbacks.snapshot(next);
  }

  const peer=createOnlinePeer(host,packet=>{
    if (!running || status==='closed' || !packet || typeof packet!=='object') return;
    lastDirectReceived=performance.now();
    setStatus('connected');
    if (host) applyInput(packet.input,Array.isArray(packet.events)?packet.events:[]);
    else {
      events=events.filter(event=>event.seq>(packet.ack||0));
      acceptSnapshot(packet.snapshot);
    }
  });

  function direct() { return performance.now()-lastDirectReceived<700; }

  function sendDirect(force=false) {
    if (!peer || status!=='connected') return;
    const now=performance.now();
    if (!force && now-lastDirectSent<28) return;
    if (peer.send(host?{snapshot,ack}:{input,events})) lastDirectSent=now;
  }

  function setStatus(next) {
    if (next===status) return;
    status=next;
    callbacks.status(next);
  }

  function schedule(delay) {
    clearTimeout(timer);
    if (running) timer=setTimeout(exchange,delay);
  }

  function wake() {
    if (!running || status!=='connected') return;
    if (busy) wakePending=true;
    else schedule(Math.max(0,22-(performance.now()-lastExchange)));
  }

  async function exchange() {
    if (!running || busy) return;
    busy=true;
    lastExchange=performance.now();
    let delay=50;
    try {
      const data=await room.exchange(host
        ? {snapshot:snapshot?{...snapshot,rtc:peer?.signal}:undefined,ack}
        : {input:{...input,rtc:peer?.signal},events});
      if (!running) return;
      if (data.closedBy) {
        running=false;
        peer?.close();
        setStatus('closed');
        return;
      }
      const ready=data.ready && data.peerConnected;
      setStatus(ready||direct()?'connected':data.ready?'reconnecting':'waiting');
      if (ready) peer?.start();
      if (host) {
        if (ready) {
          void peer?.receive(data.input?.rtc);
          callbacks.ready();
          applyInput(data.input,data.events);
        } else if (!direct()) callbacks.input({});
      } else {
        events=events.filter(event=>event.seq>(data.ack||0));
        if (data.snapshot) {
          void peer?.receive(data.snapshot.rtc);
          acceptSnapshot(data.snapshot);
        }
      }
      delay=status!=='connected'?500:direct()?225:50;
    } catch (error) {
      if (!running) return;
      if ([401,404,410].includes(error.status)) {
        running=false;
        peer?.close();
        setStatus('closed');
        return;
      }
      if (!direct()) setStatus('reconnecting');
      delay=direct()?250:450;
    } finally {
      busy=false;
      if (running) {
        const pending=wakePending && status==='connected';
        wakePending=false;
        schedule(Math.max(pending?12:8,(pending?22:delay)-(performance.now()-lastExchange)));
      }
    }
  }

  return {
    room, direct, start:exchange,
    updateInput(next) {
      const changed=next.context!==input.context || next.sprint!==input.sprint ||
        Math.abs((input.x||0)-next.x)>.06 || Math.abs((input.z||0)-next.z)>.06;
      if (changed) input={...next,revision:++inputRevision};
      sendDirect(changed);
      if (changed && !direct()) wake();
    },
    updateSnapshot(next, urgent=false) {
      snapshot={...next,frame:++frameNumber};
      sendDirect(urgent);
      if (urgent && !direct()) wake();
    },
    send(event) {
      if (events.length>=64) return;
      events.push({...event,seq:++sequence});
      sendDirect(true);
      if (!direct()) wake();
    },
    close() {
      running=false;
      clearTimeout(timer);
      peer?.close();
      return room.close();
    },
  };
}

export function onlineInvite(code) {
  return code ? joinRoom(code) : null;
}

export const hostOnlineGame = createRoom;
