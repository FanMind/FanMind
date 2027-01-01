import {expect,test} from "@playwright/test";
test.beforeEach(async({context})=>{
 await context.addCookies([{name:"fanmind_marketing_consent",value:"denied",url:"http://127.0.0.1:3100",sameSite:"Lax"}]);
});
test("visitor chats inline without login or navigation; consent, history, resize and minimize work",async({page})=>{
 let calls=0;const bodies:Array<{history:unknown[];consent:boolean}>=[];
 await page.route("**/api/public-support",async route=>{
  calls++;bodies.push(route.request().postDataJSON());expect(route.request().headers()["cookie"]).toBeUndefined();expect(route.request().headers()["authorization"]).toBeUndefined();
  await route.fulfill({json:{reply:calls===1?"FanMind unterstützt manuelle Antworten.":"Ja, der Mensch sendet selbst."}});
 });
 await page.goto("/");const url=page.url();
 await page.getByRole("button",{name:"Hilfe & Support",exact:true}).click();
 const panel=page.getByRole("dialog",{name:"FanMind Support"});await expect(panel).toBeVisible();
 const question=panel.getByRole("textbox",{name:"Deine Frage"});await expect(question).toBeFocused();await question.fill("Was kann FanMind?");
 const send=panel.getByRole("button",{name:"Frage senden"});await expect(send).toBeDisabled();expect(calls).toBe(0);
 await panel.getByRole("checkbox").click();await expect(panel.getByRole("checkbox")).toHaveCount(0);await expect(panel.getByRole("button",{name:"Einwilligung widerrufen"})).toBeVisible();await send.click();await expect(panel.getByText("FanMind unterstützt manuelle Antworten.",{exact:true})).toBeVisible();
 await question.fill("Sendet die KI automatisch?");await question.press("Enter");await expect(panel.getByText("Ja, der Mensch sendet selbst.",{exact:true})).toBeVisible();
 expect(calls).toBe(2);expect(bodies[1].history).toHaveLength(2);expect(bodies[1].consent).toBe(true);expect(page.url()).toBe(url);
 await panel.getByRole("button",{name:"Chatgröße ändern"}).click();
 const box=await panel.boundingBox();expect(box!.width).toBeLessThanOrEqual(page.viewportSize()!.width);expect(box!.height).toBeLessThanOrEqual(page.viewportSize()!.height);
 await panel.getByRole("button",{name:"Chat minimieren"}).click();await expect(panel).toHaveCount(0);
 await page.getByRole("button",{name:"Hilfe & Support",exact:true}).click();await expect(panel.getByText("Was kann FanMind?",{exact:true})).toBeVisible();
 await question.press("Escape");await expect(page.getByRole("button",{name:"Hilfe & Support",exact:true})).toBeFocused();expect(page.url()).toBe(url);
});
test("ready answers need neither consent nor an AI request",async({page})=>{
 let calls=0;await page.route("**/api/public-support",route=>{calls++;return route.abort();});
 await page.setViewportSize({width:360,height:640});
 await page.goto("/");await page.getByRole("button",{name:"Hilfe & Support",exact:true}).click();
 const panel=page.getByRole("dialog",{name:"FanMind Support"});
 // The greeting stays visible: the ready answers open at the top, also on small phones.
 await expect(panel.getByText("Hallo! Tippe auf eine Frage",{exact:false})).toBeInViewport();
 expect(await panel.getByRole("log").evaluate(element=>element.scrollTop)).toBe(0);
 await panel.getByText("Wie fange ich an?",{exact:true}).click();
 await expect(panel.getByText("erst freigeschaltet werden",{exact:false})).toBeVisible();
 await expect(panel.getByRole("link",{name:"Demo starten"})).toHaveAttribute("href","/login?demo=start");
 await panel.getByText("Was kostet es?",{exact:true}).click();
 await expect(panel.getByText("Die Anmeldung ist kostenlos",{exact:false})).toBeVisible();
 await panel.getByRole("link",{name:"Preise ansehen"}).click();
 await expect(panel).toHaveCount(0);await expect(page.locator("#preise")).toBeInViewport();
 expect(calls).toBe(0);
});
test("public chat keeps failed input, does not retry automatically and clears a new conversation",async({page})=>{
 let calls=0;await page.route("**/api/public-support",async route=>{calls++;await route.fulfill({status:503,json:{error:"public_support_unavailable"}});});
 await page.goto("/");await page.getByRole("button",{name:"Hilfe & Support",exact:true}).click();
 const panel=page.getByRole("dialog",{name:"FanMind Support"}),question=panel.getByRole("textbox",{name:"Deine Frage"});
 await panel.getByRole("checkbox").click();await question.fill("Meine Frage");await panel.getByRole("button",{name:"Frage senden"}).click();
 await expect(panel.getByRole("alert")).toContainText("nicht erreichbar");await expect(question).toHaveValue("Meine Frage");expect(calls).toBe(1);
 await panel.getByRole("button",{name:"Neues Gespräch"}).click();await expect(question).toHaveValue("");await expect(panel.getByRole("checkbox")).not.toBeChecked();await expect(panel.getByRole("alert")).toHaveCount(0);
});
test("English visitors can open the public chat in place",async({page})=>{
 await page.goto("/?lang=en");const url=page.url();await page.getByRole("button",{name:"Help & Support",exact:true}).click();await expect(page.getByRole("textbox",{name:"Your question"})).toBeVisible();expect(page.url()).toBe(url);
});

test("withdrawing consent cancels pending work and requires a fresh opt-in",async({page})=>{
 let release:()=>void=()=>{};
 const pending=new Promise<void>(resolve=>{release=resolve;});
 await page.route("**/api/public-support",async route=>{await pending;await route.fulfill({json:{reply:"Late synthetic answer"}}).catch(()=>{});});
 await page.goto("/");await page.getByRole("button",{name:"Hilfe & Support",exact:true}).click();
 const panel=page.getByRole("dialog",{name:"FanMind Support"}),question=panel.getByRole("textbox",{name:"Deine Frage"});
 await question.fill("Was kann FanMind?");await panel.getByRole("checkbox").click();
 await panel.getByRole("button",{name:"Frage senden"}).click();await expect(panel.getByRole("status")).toBeVisible();
 await panel.getByRole("button",{name:"Einwilligung widerrufen"}).click();release();
 await expect(panel.getByRole("checkbox")).not.toBeChecked();await expect(panel.getByRole("button",{name:"Frage senden"})).toBeDisabled();
 await expect(panel.getByText("Late synthetic answer",{exact:true})).toHaveCount(0);await expect(panel.getByRole("status")).toHaveCount(0);
 const bounds=await panel.boundingBox(),input=await question.boundingBox();expect(input!.y+input!.height).toBeLessThanOrEqual(bounds!.y+bounds!.height);
});

test("composer and scrollable history stay reachable when the viewport shrinks", async ({ page, isMobile }) => {
  await page.route("**/api/public-support", route =>
    route.fulfill({ json: { reply: "Synthetische Antwort. ".repeat(150) } })
  );
  await page.goto("/");
  const launcher = page.getByRole("button", { name: "Hilfe & Support" });
  await launcher.click();
  const panel = page.getByRole("dialog", { name: "FanMind Support" });
  const question = panel.getByRole("textbox", { name: "Deine Frage" });
  const send = panel.getByRole("button", { name: "Frage senden" });
  await panel.getByRole("checkbox").click();
  await question.fill("Erste Testfrage");
  await send.click();
  const history = panel.getByRole("log");
  await expect(history).toContainText("Synthetische Antwort");
  await question.focus();
  if (isMobile) await page.setViewportSize({ width: 360, height: 280 });
  await expect(question).toBeInViewport({ ratio: 1 });
  await expect(send).toBeInViewport({ ratio: 1 });
  await question.fill("Zweite Testfrage");
  await send.click();
  await expect(history).toContainText("Zweite Testfrage");
  expect(await history.evaluate(el => el.clientHeight)).toBeGreaterThan(24);
  await expect.poll(() => history.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
  await history.evaluate(el => el.scrollTo(0, 0));
  await expect.poll(() => history.evaluate(el => el.scrollTop)).toBe(0);
  if (isMobile) {
    // Model a keyboard that shrinks only the visual viewport and pans the page.
    await page.setViewportSize({ width: 360, height: 720 });
    await page.evaluate(() => {
      const viewport = window.visualViewport!;
      Object.defineProperties(viewport, {
        height: { configurable: true, value: 280 },
        offsetTop: { configurable: true, value: 60 },
      });
      viewport.dispatchEvent(new Event("resize"));
      viewport.dispatchEvent(new Event("scroll"));
    });
    const bounds = await panel.boundingBox();
    expect(bounds!.y).toBeGreaterThanOrEqual(60);
    expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(340);
    await expect(question).toBeInViewport({ ratio: 1 });
    await expect(send).toBeInViewport({ ratio: 1 });
  }
  await panel.getByRole("button", { name: "Chat minimieren" }).click();
  await expect(panel).toHaveCount(0);
  await expect(launcher).toBeFocused();
});
