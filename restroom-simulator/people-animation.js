/*
 * Upright people on a flat floor plan. Only the feet follow floor directions;
 * the head always stays above the hips on screen, even when someone walks up.
 * This module owns drawing data only. It never changes a simulation person.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.PeopleAnimation = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const STANCE_FRACTION = 0.6;

  // One full stride includes a step from each leg. Contact, weight transfer,
  // passing, and lifted recovery make eight poses across that stride. We
  // interpolate between them with distance instead of a looping CSS timer.
  function stepFrame(distance, stride, offset = 0) {
    const cycle = distance / stride + offset;
    const phase = cycle - Math.floor(cycle);
    const planted = phase < STANCE_FRACTION;
    const swing = planted ? 0 : (phase - STANCE_FRACTION) / (1 - STANCE_FRACTION);
    const eased = swing * swing * (3 - 2 * swing);
    return {
      cycle: Math.floor(cycle),
      planted,
      reach: planted ? STANCE_FRACTION / 2 - phase : STANCE_FRACTION * (eased - 0.5),
      lift: planted ? 0 : Math.sin(swing * Math.PI) * 4,
    };
  }

  function createAnimator(stride) {
    // WeakMap keeps animation state separate from routes, queues, and reports.
    // Removing a person also allows their presentation data to be collected.
    let poses = new WeakMap();

    function poseFor(person, position, time) {
      let previous = poses.get(person);
      const dx = previous ? position.x - previous.position.x : 0;
      const dy = previous ? position.y - previous.position.y : 0;
      const distance = Math.hypot(dx, dy);
      if (previous && time === previous.time && distance === 0) return previous.pose;
      if (previous?.pose && time > previous.time && distance === 0 && !previous.pose.walking) {
        previous.time = time;
        return previous.pose;
      }

      // Starting again, appearing from offstage, or snapping to a fixture is
      // a new standing pose, never a giant animated step across the room.
      const atFixture = person.status === "usingStall" || person.status === "usingSink";
      if (!previous || time < previous.time || distance > stride * 2
        || (distance > 0 && (time === previous.time || atFixture))) {
        const angle = ((person.heading ?? 180) - 90) * Math.PI / 180;
        previous = {
          position: { ...position }, time, distance: stride * 0.3,
          direction: { x: Math.cos(angle), y: Math.sin(angle) },
          feet: [], pose: null,
        };
      }

      const traveled = Math.hypot(position.x - previous.position.x, position.y - previous.position.y);
      const walking = traveled > 0.01 && time > previous.time;
      const direction = walking ? { x: dx / distance, y: dy / distance } : previous.direction;
      const totalDistance = previous.distance + (walking ? traveled : 0);
      const side = { x: -direction.y * 4.5, y: direction.x * 3 };
      const feet = [-1, 1].map((sign, index) => {
        const frame = stepFrame(totalDistance, stride, index / 2);
        const oldFoot = previous.feet[index];
        let contact;
        let lift = 0;
        if (!walking) {
          // A stopped visitor puts the raised shoe down in the same spot.
          // Their feet do not keep cycling while blocked, queued, or paused.
          contact = oldFoot?.contact ?? {
            x: position.x + side.x * sign, y: position.y + side.y * sign,
          };
        } else if (frame.planted && previous.pose?.walking && oldFoot?.planted && oldFoot.cycle === frame.cycle) {
          // Keep the supporting shoe at its WORLD floor coordinate while the
          // body passes over it. Translating both together would look like skating.
          contact = oldFoot.contact;
        } else {
          contact = {
            x: position.x + side.x * sign + direction.x * frame.reach * stride,
            y: position.y + side.y * sign + direction.y * frame.reach * stride,
          };
          lift = frame.lift;
        }
        return {
          contact, x: contact.x - position.x, y: contact.y - position.y,
          lift, planted: walking ? frame.planted : true, cycle: frame.cycle,
        };
      });

      const phase = totalDistance / stride * Math.PI * 2;
      const pose = {
        direction, feet, side,
        walking,
        frame: walking ? Math.floor((totalDistance / stride % 1) * 8) : 0,
        bob: walking ? -(Math.sin(phase * 2) ** 2) * 0.8 : 0,
        armSwing: walking ? Math.cos(phase) * 4 : 0,
      };
      poses.set(person, { position: { ...position }, time, distance: totalDistance, direction, feet, pose });
      return pose;
    }

    return { poseFor, reset() { poses = new WeakMap(); } };
  }

  return { createAnimator, stepFrame };
});
