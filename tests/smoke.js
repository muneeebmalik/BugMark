"use strict";
const { run, assert } = require("./smoke-common");
run(async (page, base) => {
  await page.goto(base + "/?demo=1#dashboard", { waitUntil: "networkidle2" });
  await page.waitForFunction(() => /^\d+$/.test(document.getElementById("statTotal").textContent.trim()));
  const total = await page.$eval("#statTotal", (el) => el.textContent.trim());
  assert(Number(total) > 0, "dashboard total bugs shown, got " + total);
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll(".workspace-list [data-ws]")]
      .find((b) => b.textContent.includes("Web Platform"));
    btn.click();
  });
  await page.waitForFunction(() => document.getElementById("workspaceProjects").textContent.trim().length > 0);
  console.log("BugMark smoke: total bugs", total, "| workspace detail ok");
}).catch((e) => { console.error(e); process.exit(1); });
