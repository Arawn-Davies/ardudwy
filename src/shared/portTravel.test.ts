import { expect, test, vi } from "vitest";

test("tp leics transfers once and lands at the Clock Tower on foot", async () => {
  const places = {places:[],areas:[]};
  const still = {moveX:0,moveY:0,lookX:0,lookY:0,run:false,jump:false};
  const source = await import("./port");
  const homePlayer = source.createPlayer(0,0,()=>10,places);
  source.createTown([],()=>10);
  expect(source.command("tp leics")).toContain("Leicestershire");
  const transfer = source.travelPending();
  expect(JSON.parse(transfer)).toMatchObject({to:"leicestershire",kind:"walk"});
  expect(source.travelPending()).toBe("");
  vi.resetModules();
  vi.stubGlobal("location",{search:"?region=leicestershire"});
  try {
    const destination = await import("./port");
    const player = destination.createPlayer(0,0,()=>10,places);
    destination.createTown([],()=>10);
    expect(destination.arrive(transfer)).toBe(true);
    const start = (await import("../region/active")).region().start;
    expect(player.step(still,1/60)).toMatchObject({x:start.x,z:start.z});
    destination.teleport(10,20);
    destination.command("tp leics");
    expect(destination.travelPending()).toBe("");
    expect(player.step(still,1/60)).toMatchObject({x:start.x,z:start.z});
    expect(destination.command("tp harlech")).toContain("Harlech");
    const back = destination.travelPending();
    expect(JSON.parse(back)).toMatchObject({to:"gogledd-cymru",kind:"walk"});
    expect(source.arrive(back)).toBe(true);
    const home = (await import("../../regions/gogledd-cymru")).gogleddCymru.walkStart!;
    expect(source.command("tp HARLECH")).toContain("Harlech");
    expect(source.travelPending()).toBe("");
    expect(homePlayer.step(still,1/60)).toMatchObject(home);
  } finally {
    vi.unstubAllGlobals();
    vi.resetModules();
  }
});
