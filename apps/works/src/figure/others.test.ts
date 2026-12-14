import { afterEach, describe, expect, test } from "bun:test";

import {
  Flag,
  type LiveMember,
  type LiveRoom,
  type Motion,
  type RoomState,
  type Step,
} from "@sequoia-leaf/kit/realtime.ts";
import { POSE } from "@sequoia-leaf/kit/skin.ts";

import {
  attachLive,
  detachLive,
  livePositionOf,
  onLiveJoined,
  onLiveLeft,
  onLiveStatus,
  onLiveWelcome,
  stepOthers,
  visibleOthers,
} from "./others.ts";
import { leave, placeYou } from "./you.ts";

interface FakeRoom {
  readonly room: LiveRoom;
  readonly moves: { step: Step; jumped: boolean }[];
  readonly samples: Map<number, Motion>;
  state: RoomState;
}

function fakeRoom(): FakeRoom {
  const moves: { step: Step; jumped: boolean }[] = [];
  const samples = new Map<number, Motion>();
  const fake: FakeRoom = {
    moves,
    samples,
    state: { at: "in" },
    room: {
      members: () => new Map(),
      you: () => 1,
      move: (step, jumped = false) => {
        moves.push({ step, jumped });
      },
      act: () => {},
      send: () => {},
      sample: (id) => samples.get(id) ?? null,
      serverNow: () => 0,
      rtt: () => null,
      go: () => {},
      state: () => fake.state,
      close: () => {},
    },
  };
  return fake;
}

const member = (id: number, player: string, name: string): LiveMember => ({
  id,
  player,
  name,
  rank: null,
  guest: false,
});

afterEach(() => {
  detachLive();
  leave();
});

describe("live figures in a Works yard", () => {
  test("owner broadcasts initial standing position as a jump, walks smoothly, and marks teleports", () => {
    const fake = fakeRoom();
    const owner = placeYou({ x: 120, y: 180 });
    attachLive(fake.room);
    onLiveWelcome(1, [member(1, "p-owner", "EchoLuu")]);

    stepOthers(0.05);
    expect(fake.moves).toHaveLength(1);
    expect(fake.moves[0]?.jumped).toBe(true);
    expect(fake.moves[0]?.step.x).toBe(120);
    expect(fake.moves[0]?.step.y).toBe(180);

    // Smooth step: not flagged as a jump.
    owner.x = 123;
    owner.y = 180;
    owner.moving = true;
    stepOthers(0.05);
    expect(fake.moves).toHaveLength(2);
    expect(fake.moves[1]?.jumped).toBe(false);
    expect(fake.moves[1]?.step.vx).toBeCloseTo(60, 1);
    expect((fake.moves[1]?.step.flags ?? 0) & Flag.Moving).toBe(Flag.Moving);

    // Teleport (e.g. backToDoor): flagged as a jump with zero velocity.
    owner.put(400, 500);
    stepOthers(0.05);
    expect(fake.moves).toHaveLength(3);
    expect(fake.moves[2]?.jumped).toBe(true);
    expect(fake.moves[2]?.step.vx).toBe(0);
    expect(fake.moves[2]?.step.vy).toBe(0);

    // Reconnect welcome forces an immediate fresh position broadcast.
    onLiveWelcome(1, [member(1, "p-owner", "EchoLuu")]);
    stepOthers(0.05);
    expect(fake.moves).toHaveLength(4);
    expect(fake.moves[3]?.jumped).toBe(true);
  });

  test("visitor renders the yard owner once sampled, tracks their position, and fades out on leave or long drop", () => {
    const fake = fakeRoom();
    attachLive(fake.room);
    const echo = member(2, "p-echo", "EchoLuu");
    const idleVisitor = member(3, "p-other", "Guest");
    onLiveWelcome(1, [member(1, "p-me", "Notes"), echo, idleVisitor]);

    // Nobody has reported a position yet (idle visitors never show up at 0,0).
    stepOthers(0.1);
    expect(visibleOthers()).toEqual([]);
    expect(livePositionOf("p-echo")).toBeNull();

    // Owner sends motion -> appears and fades in.
    fake.samples.set(2, { x: 320, y: 240, vx: 64, vy: 0, facing: 2, pose: POSE.stepA, flags: Flag.Moving, jump: 1 });
    stepOthers(0.1);
    expect(visibleOthers()).toHaveLength(1);
    expect(visibleOthers()[0]?.member.name).toBe("EchoLuu");
    expect(livePositionOf("p-echo")).toEqual({ x: 320, y: 240 });
    expect(livePositionOf("p-other")).toBeNull();

    // Owner moves -> position updates live.
    fake.samples.set(2, { x: 350, y: 260, vx: 0, vy: 0, facing: 0, pose: POSE.stand, flags: 0, jump: 1 });
    stepOthers(0.5);
    expect(visibleOthers()[0]?.alpha).toBe(1);
    expect(livePositionOf("p-echo")).toEqual({ x: 350, y: 260 });

    // Owner leaves -> fades out smoothly and clears.
    onLiveLeft(2);
    stepOthers(0.1);
    expect(visibleOthers()[0]?.alpha).toBeLessThan(1);
    stepOthers(0.5);
    expect(visibleOthers()).toEqual([]);
    expect(livePositionOf("p-echo")).toBeNull();

    // Owner rejoins, then connection drops for >5s -> fades out.
    onLiveJoined(echo);
    fake.samples.set(2, { x: 100, y: 120, vx: 0, vy: 0, facing: 0, pose: POSE.stand, flags: 0, jump: 2 });
    stepOthers(0.5);
    expect(livePositionOf("p-echo")).toEqual({ x: 100, y: 120 });

    fake.state = { at: "down", ms: 6000 };
    stepOthers(0.5);
    expect(visibleOthers()).toEqual([]);

    // Replaced status detaches room cleanly.
    onLiveStatus("replaced");
    stepOthers(0.1);
    expect(visibleOthers()).toEqual([]);
  });

  test("across a restart a late walker keeps the same pose, even if somebody else gets their number", () => {
    const fake = fakeRoom();
    attachLive(fake.room);
    const owner = member(2, "owner", "Owner");
    const away = member(3, "late", "Late");
    const step = { x: 22, y: 7, vx: 0, vy: 0, facing: 0, pose: 0, flags: 0, jump: 0 };
    onLiveWelcome(1, [owner, away]);
    fake.samples.set(2, step);
    fake.samples.set(3, { ...step, x: 33 });
    stepOthers(0.5);
    fake.state = { at: "down", ms: 9000, restarting: true };
    stepOthers(0.5);
    expect(visibleOthers().map((f) => f.alpha)).toEqual([1, 1]);
    fake.state = { at: "in" };
    fake.samples.clear();
    onLiveWelcome(3, [member(2, "other", "Other")], true);
    fake.samples.set(2, { ...step, x: 55 });
    stepOthers(0.5);
    expect(livePositionOf("owner")?.x).toBe(22);
    expect(livePositionOf("other")?.x).toBe(55);
    onLiveJoined({ ...owner, id: 7 });
    fake.samples.set(7, { ...step, x: 44 });
    stepOthers(0.01);
    expect(visibleOthers().find((f) => f.member.player === "owner")).toMatchObject({ x: 44, alpha: 1 });
    stepOthers(6);
    expect(livePositionOf("late")).toBeNull();
    onLiveLeft(2);
    stepOthers(1);
    expect(visibleOthers().map((f) => f.member.player)).toEqual(["owner"]);
  });

  test("a figure going somewhere heads the way it goes, and one standing the way it faces, for its marker far out", () => {
    const fake = fakeRoom();
    attachLive(fake.room);
    onLiveWelcome(1, [member(1, "p-me", "Notes"), member(2, "p-echo", "EchoLuu")]);
    // Driving north-east at a road's pace, facing right.
    fake.samples.set(2, {
      x: 320,
      y: 240,
      vx: 588,
      vy: -588,
      facing: 2,
      pose: POSE.stand,
      flags: Flag.Moving,
      jump: 1,
    });
    stepOthers(0.1);
    expect(visibleOthers()[0]?.head).toBeCloseTo(-Math.PI / 4, 6);
    // Standing, facing up.
    fake.samples.set(2, { x: 320, y: 240, vx: 0, vy: 0, facing: 3, pose: POSE.stand, flags: 0, jump: 1 });
    stepOthers(0.1);
    expect(visibleOthers()[0]?.head).toBe(-Math.PI / 2);
  });
});
