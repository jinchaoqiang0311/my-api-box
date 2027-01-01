import { readFile } from "node:fs/promises"

import { OPTIONS_PAGE_PATH } from "~/constants/extensionPages"
import { expect, test } from "~~/e2e/fixtures/extensionTest"
import {
  forceExtensionLanguage,
  stubLlmMetadataIndex,
} from "~~/e2e/utils/commonUserFlows"

const COMMUNITY_CATALOG_URL =
  "https://raw.githubusercontent.com/jinchaoqiang0311/my-api-box/main/public/community-resources.v1.json"

test("community images persist successful remote bytes across offline reloads", async ({
  context,
  page,
  extensionId,
}) => {
  await forceExtensionLanguage(page, "en")
  await stubLlmMetadataIndex(context)
  let online = true
  let catalogRequests = 0
  let remoteImageRequests = 0
  const imageBytes = await readFile("resources/wechat_group.webp")
  const imageUrl = "https://community.example.test/wechat.webp"
  await context.route(COMMUNITY_CATALOG_URL, (route) => {
    catalogRequests += 1
    return online
      ? route.fulfill({
          json: {
            schemaVersion: 1,
            channels: [{ id: "wechat", qrCode: { url: imageUrl } }],
          },
        })
      : route.abort("internetdisconnected")
  })
  await context.route(`${imageUrl}*`, (route) => {
    remoteImageRequests += 1
    return online
      ? route.fulfill({ contentType: "image/webp", body: imageBytes })
      : route.abort("internetdisconnected")
  })
  await page.goto(`chrome-extension://${extensionId}/${OPTIONS_PAGE_PATH}`)
  await expect.poll(() => catalogRequests).toBeGreaterThan(0)

  const openCommunity = () =>
    page.getByTestId("sidebar-footer-community").click()
  const openWechat = () =>
    page.getByRole("button", { name: "WeChat group", exact: true }).click()
  const preview = page.getByRole("dialog", {
    name: "WeChat group",
    exact: true,
  })
  const image = preview.getByRole("img", { name: "WeChat group", exact: true })
  const expectDecodedImage = async () => {
    await expect(image).toBeVisible()
    await expect
      .poll(() =>
        image.evaluate(
          (element: HTMLImageElement) =>
            element.complete && element.naturalWidth > 0,
        ),
      )
      .toBe(true)
  }

  await openCommunity()
  await expect(
    page.getByRole("button", { name: "WeChat group", exact: true }),
  ).toBeVisible()
  await expect(
    page.getByRole("button", { name: "Telegram", exact: true }),
  ).toHaveCount(0)
  await expect.poll(() => remoteImageRequests).toBeGreaterThan(0)
  await openWechat()
  await expectDecodedImage()
  expect(
    await image.evaluate(
      (element: HTMLImageElement) => new URL(element.src).origin,
    ),
  ).toBe(`chrome-extension://${extensionId}`)
  await expect(preview.getByRole("status")).toHaveCount(0)
  await preview.getByRole("button", { name: "Close", exact: true }).click()

  online = false
  await context.setOffline(true)
  await page.reload()
  await openCommunity()
  await expect(
    page.getByRole("button", { name: "WeChat group", exact: true }),
  ).toBeVisible()
  await expect(
    page.getByRole("button", { name: "Telegram", exact: true }),
  ).toHaveCount(0)
  await openWechat()
  await expectDecodedImage()
  await expect(image).toHaveAttribute("src", /^blob:/)
  await expect(preview.getByRole("status")).toHaveCount(0)
  await expect(
    preview.getByRole("button", { name: "Open community page", exact: true }),
  ).toBeVisible()
})
