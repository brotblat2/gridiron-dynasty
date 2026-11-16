import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createMatch,selectPlay,stepMatch} from '../dist/match.js';
import {createOnlinePlayback,guestKickValue,onlineInputContext,onlineSnapshot,readOnlineSnapshot} from '../dist/online-game.js';

const dt=1/60;
const home={abbr:'HME',overall:79};
const away={abbr:'AWY',overall:78};

test('the guest carrier responds between packets, and the ball follows the same position',()=>{
  const host=createMatch({home,away,userTeam:'away',practice:true,multiplayer:true,seed:115});
  selectPlay(host,'slants','away');
  selectPlay(host,'cover-3','home');
  stepMatch(host,dt,{away:{snap:true}});
  for(let i=0;i<25;i++) stepMatch(host,dt);
  const snapshot=onlineSnapshot(host,false);
  const guest=readOnlineSnapshot(snapshot,{home,away});
  const playback=createOnlinePlayback();
  const start=playback(guest,{},100,100,false);
  const move=playback(guest,{x:1,z:0,sprint:true},100,120,false);
  const id=guest.play.ball.carrierId;
  const before=start.players.find(player=>player.id===id);
  const after=move.players.find(player=>player.id===id);
  assert.equal(id,guest.play.controlledId);
  assert.ok(after.x>before.x);
  assert.ok(Math.abs((move.ball.x-start.ball.x)-(after.x-before.x))<1e-8);
  assert.equal(guest.play.players.find(player=>player.id===id).x,before.x);
  const next={...guest,sceneId:guest.sceneId+1};
  assert.equal(playback(next,{x:1,z:0},121,121,false).ball.x,guest.play.ball.x);
});

test('guest kick timing uses the chosen meter position and changes the input context',()=>{
  const host=createMatch({home,away,multiplayer:true,seed:17});
  const context=onlineInputContext(host);
  const projected=guestKickValue({...host.kick,elapsed:.76},80);
  assert.ok(projected>.5 && projected<1);
  stepMatch(host,dt,{away:{kick:true,kickValue:projected}});
  assert.equal(host.kick.power,projected);
  assert.notEqual(onlineInputContext(host),context);
  stepMatch(host,dt,{away:{kick:true,kickValue:.51}});
  assert.equal(host.kick.accuracy,.51);
});
