const suffix = /^(jr\.?|sr\.?|ii|iii|iv|v)$/i;
const clamp = (value,min,max) => Math.max(min,Math.min(max,value));
const overlaps = (a,b) => Math.abs(a.x-b.x)<(a.width+b.width)*.5+2 && Math.abs(a.y-b.y)<15;

export function playerIdentity(player) {
  return '#'+player.number+' '+(player.name || player.role)+(player.name ? ' · '+player.role : '');
}

function surname(player) {
  const names = player.name?.trim().split(/\s+/) || [];
  return (suffix.test(names.at(-1) || '') ? names.at(-2) : names.at(-1)) || player.role;
}

export function layoutPlayerLabels(candidates, width, height) {
  const placed = [];
  for (const candidate of [...candidates].sort((a,b)=>b.priority-a.priority || a.depth-b.depth)) {
    const compact = '#'+candidate.number;
    const named = compact+' '+surname(candidate);
    // Number, surname, then progressively lower or higher rows in crowded formations.
    const texts = [named,compact];
    let label;
    for (const dy of [0,-15,15,-30,30,-45,45,-60,60,-75,75]) {
      for (const text of texts) {
        const w = Math.min(114,Math.max(25,text.length*6.2+9));
        const next = {x:clamp(candidate.x,w/2+3,width-w/2-3),
          y:clamp(candidate.y+dy,42,height-10),width:w,text};
        if (placed.some(item=>overlaps(item,next))) continue;
        label=next;
        break;
      }
      if (label) break;
    }
    placed.push({...candidate,anchorX:candidate.x,anchorY:candidate.y,...(label ?? { x:clamp(candidate.x,16,width-16),y:clamp(candidate.y,42,height-10),width:27,text:compact })});
  }
  return placed;
}

export function createPlayerLabels(root) {
  const badges = [];
  return (play, renderer, mode, width, height) => {
    if (!play || !renderer?.project || mode==='off' || width<60 || height<70) {
      root.hidden=true;
      return;
    }
    root.hidden=false;
    const candidates=[];
    for (const player of play.players) {
      const priority = player.id===play.controlledId ? 2 : Number(player.id===play.ball?.carrierId);
      if (mode==='featured' && !priority) continue;
      const point=renderer.project(player.x,Math.max(0,player.y||0)+2.28,player.z);
      if (!point.visible || point.x<0 || point.x>width || point.y<0 || point.y>height) continue;
      candidates.push({ ...point, y:point.y+1, number:player.number ?? '–', name:player.name, team:player.team, role:player.role, priority });
    }
    const labels=layoutPlayerLabels(candidates,width,height);
    for (const [i,label] of labels.entries()) {
      if (!badges[i]) {
        const badge=root.ownerDocument.createElement('span');
        const leader=root.ownerDocument.createElement('span');
        badge.className='player-label';
        leader.className='player-label-leader';
        badges[i]={badge,leader};
        root.append(leader,badge);
      }
      const {badge,leader}=badges[i];
      const dx=label.anchorX-label.x;
      const dy=label.anchorY-label.y;
      const length=Math.hypot(dx,dy);
      leader.hidden=length<14;
      if (!leader.hidden) {
        leader.style.width=`${length}px`;
        leader.style.transform=`translate(${label.x}px,${label.y}px) rotate(${Math.atan2(dy,dx)}rad)`;
      }
      if (badge.textContent!==label.text) badge.textContent=label.text;
      badge.dataset.team=label.team;
      badge.dataset.priority=label.priority;
      badge.style.transform=`translate3d(${Math.round(label.x-label.width/2)}px,${Math.round(label.y-7)}px,0)`;
      badge.style.width=label.width+'px';
      badge.hidden=false;
    }
    for (let i=labels.length;i<badges.length;i++) {
      badges[i].badge.hidden=true;
      badges[i].leader.hidden=true;
    }
  };
}
