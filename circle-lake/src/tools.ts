import { point, signedAngle } from './model.ts';

/** Conservative direct escape: the monster immediately heads to the destination. */
export function directEscape(x:number,y:number,monster:number,destination:number,speed:number) {
  const [tx,ty]=point(destination);
  const boatDistance=Math.hypot(tx-x,ty-y);
  const monsterDistance=Math.abs(signedAngle(monster,destination));
  return {boatDistance,monsterDistance,boatTime:boatDistance,monsterTime:monsterDistance/speed,
    safe:boatDistance < monsterDistance/speed};
}
