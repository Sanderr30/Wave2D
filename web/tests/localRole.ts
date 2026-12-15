import type { Page } from "@playwright/test";

// These profiles only exist on the isolated, opt-in loopback listener.
// A normal browser context stays a guest, including a phone joining by QR.
export async function localRole(
  page: Page,
  role: "admin" | "teacher" | "student" = "admin",
) {
  await page.addInitScript((role) => {
    if (window.top === window && !sessionStorage.getItem("wave2d.itmo.profile"))
      sessionStorage.setItem("wave2d.itmo.profile", role);
  }, role);
}
