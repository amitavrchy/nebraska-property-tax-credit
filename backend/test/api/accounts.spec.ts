import { boot, Ctx, PASSWORD } from "./app";
let c: Ctx; beforeAll(async () => { c = await boot(); }); afterAll(() => c.app.close());
const cookie = (r: any) => String(r.headers["set-cookie"]).split(";")[0];
const reg = (email: string, over = {}) => c.http().post("/v1/auth/register").send({ email, password: PASSWORD, name: "Pat Doe", role: "HOMEOWNER", organizationName: "Org One", ...over });

describe("accounts", () => {
  it("signs up, hides secrets and keeps the refresh token in an httpOnly cookie", async () => {
    const r = await reg("Pat@Example.com").expect(201);
    expect(r.body.user.email).toBe("pat@example.com");
    expect(JSON.stringify(r.body)).not.toMatch(/passwordHash|refreshToken/);
    expect(r.headers["cache-control"]).toBe("no-store");
    expect(String(r.headers["set-cookie"])).toMatch(/HttpOnly.*SameSite=Strict/i);
  });
  it("gives phones the refresh token in the body instead", async () => {
    const r = await c.http().post("/v1/auth/login").set("X-Client", "mobile").send({ email: "pat@example.com", password: PASSWORD }).expect(200);
    expect(r.body.refreshToken).toBeTruthy(); expect(r.headers["set-cookie"]).toBeUndefined();
  });
  it("rejects duplicates, weak passwords, unknown fields and privileged roles", async () => {
    await reg("pat@example.com").expect(409);
    await reg("a@example.com", { password: "short" }).expect(400);
    await reg("b@example.com", { isAdmin: true }).expect(400);
    await reg("c@example.com", { role: "SYSTEM_ADMIN" }).expect(400);
  });
  it("ends every session in the chain when a used refresh token returns", async () => {
    const first = cookie(await c.http().post("/v1/auth/login").send({ email: "pat@example.com", password: PASSWORD }));
    const second = cookie(await c.http().post("/v1/auth/refresh").set("Cookie", first).expect(200));
    await c.http().post("/v1/auth/refresh").set("Cookie", first).expect(401);
    await c.http().post("/v1/auth/refresh").set("Cookie", second).expect(401);
  });
  it("lets a phone repeat a refresh whose reply was lost, and still catches a copied token", async () => {
    const swap = (t: string, phone = true) => { const r = c.http().post("/v1/auth/refresh"); return (phone ? r.set("X-Client", "mobile") : r).send({ refreshToken: t }); };
    const start = async () => (await c.http().post("/v1/auth/login").set("X-Client", "mobile").send({ email: "pat@example.com", password: PASSWORD })).body.refreshToken as string;
    const a = await start(), lost = (await swap(a).expect(200)).body.refreshToken, b = (await swap(a).expect(200)).body.refreshToken;
    expect((await swap(b).expect(200)).body.refreshToken).toBeTruthy();
    // The replacement was used, so the old token can no longer be a lost reply.
    await swap(a).expect(401);
    const d = await start(), held = (await swap(d).expect(200)).body.refreshToken, e = (await swap(d).expect(200)).body.refreshToken;
    // Someone kept the cancelled replacement: that ends the chain for everyone.
    await swap(held).expect(401); await swap(e).expect(401); expect(lost).not.toBe(b);
  });
  it("lets only one of two simultaneous refreshes win", async () => {
    const k = cookie(await c.http().post("/v1/auth/login").send({ email: "pat@example.com", password: PASSWORD }));
    const codes = (await Promise.all([1, 2].map(() => c.http().post("/v1/auth/refresh").set("Cookie", k)))).map((r) => r.status).sort();
    expect(codes).toEqual([200, 401]);
  });
  it("locks an account after repeated wrong passwords, with the same message", async () => {
    await reg("lock@example.com").expect(201);
    for (let i = 0; i < 8; i++) await c.http().post("/v1/auth/login").send({ email: "lock@example.com", password: "wrong" }).expect(401);
    const r = await c.http().post("/v1/auth/login").send({ email: "lock@example.com", password: PASSWORD }).expect(401);
    const u = await c.http().post("/v1/auth/login").send({ email: "nobody@example.com", password: PASSWORD }).expect(401);
    expect(r.body.error.message).toBe(u.body.error.message);
  });
  it("cuts off a disabled account at once", async () => {
    const r = await reg("off@example.com"); const me = c.as(r.body.accessToken);
    await me.get("/v1/auth/me").expect(200);
    await c.db.user.update({ where: { email: "off@example.com" }, data: { disabledAt: new Date() } });
    await me.get("/v1/auth/me").expect(401);
  });
  it("resets a forgotten password once, ends old sessions and never says who has an account", async () => {
    const old = cookie(await reg("forgot@example.com").expect(201));
    const known = (await c.http().post("/v1/auth/forgot").send({ email: "forgot@example.com" }).expect(200)).body;
    expect((await c.http().post("/v1/auth/forgot").send({ email: "nobody@example.com" }).expect(200)).body).toEqual({ sent: true });
    const token = known.devLink.split("#")[1];
    await c.http().post("/v1/auth/reset").send({ token, newPassword: "short" }).expect(400);
    await c.http().post("/v1/auth/reset").send({ token, newPassword: "a-brand-new-one" }).expect(200);
    await c.http().post("/v1/auth/reset").send({ token, newPassword: "another-new-one" }).expect(400);
    await c.http().post("/v1/auth/refresh").set("Cookie", old).expect(401);
    await c.http().post("/v1/auth/login").send({ email: "forgot@example.com", password: "a-brand-new-one" }).expect(200);
  });
  it("answers health and readiness without a login, and nothing private", async () => {
    await c.http().get("/health").expect(200); await c.http().get("/ready").expect(200); await c.http().get("/v1/filings").expect(401);
  });
});
