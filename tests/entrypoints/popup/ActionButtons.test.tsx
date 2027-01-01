import { within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import type { ReactNode } from "react"
import { afterEach, describe, expect, it, vi } from "vitest"

import {
  PRODUCT_ANALYTICS_ACTION_IDS,
  PRODUCT_ANALYTICS_ENTRYPOINTS,
  PRODUCT_ANALYTICS_FEATURE_IDS,
  PRODUCT_ANALYTICS_SURFACE_IDS,
  type ProductAnalyticsActionId,
  type ProductAnalyticsFeatureId,
} from "~/services/productAnalytics/contracts"
import { fireEvent, render, screen } from "~~/tests/test-utils/render"

vi.mock("~/contexts/UserPreferencesContext", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("~/contexts/UserPreferencesContext")>()
  return {
    ...actual,
    UserPreferencesProvider: ({ children }: { children: ReactNode }) =>
      children,
    useUserPreferencesContext: () => ({
      themeMode: "system",
      updateThemeMode: vi.fn().mockResolvedValue(true),
    }),
  }
})

// Shared mocks to control account data and capture bulk check-in clicks.
let displayDataMock: any[] = []
const handleOpenExternalCheckInsMock = vi.fn()
const trackProductAnalyticsActionStartedMock = vi.hoisted(() => vi.fn())

vi.mock("~/features/AccountManagement/data/AccountDataContext", () => ({
  useAccountDataContext: () => ({
    displayData: displayDataMock,
  }),
}))

vi.mock("~/features/AccountManagement/actions/AccountActionsContext", () => ({
  useAccountActionsContext: () => ({
    handleOpenExternalCheckIns: handleOpenExternalCheckInsMock,
  }),
}))

vi.mock("~/services/productAnalytics/actions", () => ({
  trackProductAnalyticsActionStarted: (...args: any[]) =>
    trackProductAnalyticsActionStartedMock(...args),
}))

afterEach(() => {
  vi.restoreAllMocks()
  displayDataMock = []
  handleOpenExternalCheckInsMock.mockReset()
  trackProductAnalyticsActionStartedMock.mockReset()
})

const expectPopupAction = ({
  featureId,
  actionId,
  surfaceId = PRODUCT_ANALYTICS_SURFACE_IDS.PopupActionBar,
}: {
  featureId: ProductAnalyticsFeatureId
  actionId: ProductAnalyticsActionId
  surfaceId?: (typeof PRODUCT_ANALYTICS_SURFACE_IDS)[keyof typeof PRODUCT_ANALYTICS_SURFACE_IDS]
}) => {
  expect(trackProductAnalyticsActionStartedMock).toHaveBeenCalledWith({
    featureId,
    actionId,
    surfaceId,
    entrypoint: PRODUCT_ANALYTICS_ENTRYPOINTS.Popup,
  })
}

async function openActionMenu(user = userEvent.setup()) {
  await user.click(
    await screen.findByRole("button", {
      name: "common:labels.moreActions",
    }),
  )
  return await screen.findByRole("menu")
}

describe("popup ActionButtons", () => {
  it.each([false, true])(
    "lists external check-ins in the overflow menu for accounts with custom URLs (allChecked: %s)",
    async (allChecked) => {
      displayDataMock = [false, true].map((checked, index) => ({
        id: `account-${index}`,
        checkIn: {
          customCheckIn: {
            url: `https://example.com/${index}`,
            isCheckedInToday: allChecked || checked,
          },
        },
      }))
      const { default: ActionButtons } = await import(
        "~/entrypoints/popup/components/ActionButtons"
      )
      render(
        <ActionButtons
          primaryActionLabel="addAccount"
          onPrimaryAction={vi.fn()}
        />,
      )
      const menu = await openActionMenu()
      const menuItem = within(menu).getByRole("menuitem", {
        name: "ui:navigation.externalCheckinAll",
      })
      expect(menuItem).toBeInTheDocument()
      expect(menuItem).not.toHaveAttribute("aria-disabled", "true")
    },
  )

  it("tracks the account primary action with popup action bar metadata", async () => {
    const onPrimaryAction = vi.fn()
    const { default: ActionButtons } = await import(
      "~/entrypoints/popup/components/ActionButtons"
    )
    render(
      <ActionButtons
        primaryActionLabel="addAccount"
        onPrimaryAction={onPrimaryAction}
        primaryAnalyticsAction={{
          featureId: PRODUCT_ANALYTICS_FEATURE_IDS.AccountManagement,
          actionId: PRODUCT_ANALYTICS_ACTION_IDS.OpenCreateAccountDialog,
        }}
      />,
    )

    fireEvent.click(await screen.findByRole("button", { name: "addAccount" }))

    expect(onPrimaryAction).toHaveBeenCalledTimes(1)
    expectPopupAction({
      featureId: PRODUCT_ANALYTICS_FEATURE_IDS.AccountManagement,
      actionId: PRODUCT_ANALYTICS_ACTION_IDS.OpenCreateAccountDialog,
    })
  })

  it("tracks opening the bookmark dialog instead of a bookmark creation attempt", async () => {
    const onPrimaryAction = vi.fn()
    const { default: ActionButtons } = await import(
      "~/entrypoints/popup/components/ActionButtons"
    )
    render(
      <ActionButtons
        primaryActionLabel="addBookmark"
        onPrimaryAction={onPrimaryAction}
        primaryAnalyticsAction={{
          featureId: PRODUCT_ANALYTICS_FEATURE_IDS.BookmarkManagement,
          actionId: PRODUCT_ANALYTICS_ACTION_IDS.OpenCreateBookmarkDialog,
        }}
      />,
    )

    fireEvent.click(await screen.findByRole("button", { name: "addBookmark" }))

    expect(onPrimaryAction).toHaveBeenCalledTimes(1)
    expectPopupAction({
      featureId: PRODUCT_ANALYTICS_FEATURE_IDS.BookmarkManagement,
      actionId: PRODUCT_ANALYTICS_ACTION_IDS.OpenCreateBookmarkDialog,
    })
    // `create_bookmark` must stay reserved for the save span.
    expect(trackProductAnalyticsActionStartedMock).not.toHaveBeenCalledWith(
      expect.objectContaining({
        actionId: PRODUCT_ANALYTICS_ACTION_IDS.CreateBookmark,
      }),
    )
  })

  it("opens auto check-in page and triggers run when quick check-in menu item is selected", async () => {
    vi.resetModules()
    const navigation = await import("~/utils/navigation")
    const openAutoCheckinPageSpy = vi
      .spyOn(navigation, "openAutoCheckinPage")
      .mockImplementation(vi.fn() as any)

    const { default: ActionButtons } = await import(
      "~/entrypoints/popup/components/ActionButtons"
    )
    render(
      <ActionButtons
        primaryActionLabel="addAccount"
        onPrimaryAction={vi.fn()}
      />,
    )

    const menu = await openActionMenu()
    const quickCheckinItem = within(menu).getByRole("menuitem", {
      name: "ui:navigation.autoCheckinRunNow",
    })

    await userEvent.click(quickCheckinItem)

    expect(openAutoCheckinPageSpy).toHaveBeenCalledWith({ runNow: "true" })
  })

  it("routes popup navigation shortcuts from the overflow menu", async () => {
    vi.resetModules()
    const navigation = await import("~/utils/navigation")
    const openKeysPageSpy = vi
      .spyOn(navigation, "openKeysPage")
      .mockImplementation(vi.fn() as any)
    const openModelsPageSpy = vi
      .spyOn(navigation, "openModelsPage")
      .mockImplementation(vi.fn() as any)

    const { default: ActionButtons } = await import(
      "~/entrypoints/popup/components/ActionButtons"
    )
    render(
      <ActionButtons
        primaryActionLabel="addAccount"
        onPrimaryAction={vi.fn()}
      />,
    )

    const user = userEvent.setup()
    const keysMenu = await openActionMenu(user)
    await user.click(
      within(keysMenu).getByRole("menuitem", { name: "ui:navigation.keys" }),
    )
    expect(openKeysPageSpy).toHaveBeenCalledTimes(1)

    const modelsMenu = await openActionMenu(user)
    await user.click(
      within(modelsMenu).getByRole("menuitem", {
        name: "ui:navigation.models",
      }),
    )
    expect(openModelsPageSpy).toHaveBeenCalledTimes(1)
  })

  it("disables the external check-in menu item when no custom check-in URLs exist", async () => {
    const { default: ActionButtons } = await import(
      "~/entrypoints/popup/components/ActionButtons"
    )
    render(
      <ActionButtons
        primaryActionLabel="addAccount"
        onPrimaryAction={vi.fn()}
      />,
    )

    const menu = await openActionMenu()
    expect(
      within(menu).getByRole("menuitem", {
        name: "ui:navigation.externalCheckinAll",
      }),
    ).toHaveAttribute("aria-disabled", "true")
  })

  it("opens all external check-ins from the overflow menu", async () => {
    displayDataMock = [
      {
        id: "a1",
        checkIn: { customCheckIn: { url: "https://checkin.a1" } },
      },
    ]
    const { default: ActionButtons } = await import(
      "~/entrypoints/popup/components/ActionButtons"
    )
    render(
      <ActionButtons
        primaryActionLabel="addAccount"
        onPrimaryAction={vi.fn()}
      />,
    )

    const menu = await openActionMenu()
    const externalItem = within(menu).getByRole("menuitem", {
      name: "ui:navigation.externalCheckinAll",
    })

    await userEvent.click(externalItem)

    expect(handleOpenExternalCheckInsMock).toHaveBeenCalledWith(
      displayDataMock,
      {
        openAll: true,
        openInNewWindow: false,
        analyticsContext: {
          featureId: PRODUCT_ANALYTICS_FEATURE_IDS.AutoCheckin,
          actionId: PRODUCT_ANALYTICS_ACTION_IDS.OpenPopupExternalCheckIns,
          surfaceId: PRODUCT_ANALYTICS_SURFACE_IDS.PopupActionBar,
          entrypoint: PRODUCT_ANALYTICS_ENTRYPOINTS.Popup,
        },
      },
    )
    expect(trackProductAnalyticsActionStartedMock).not.toHaveBeenCalledWith({
      featureId: PRODUCT_ANALYTICS_FEATURE_IDS.AutoCheckin,
      actionId: PRODUCT_ANALYTICS_ACTION_IDS.OpenPopupExternalCheckIns,
      surfaceId: PRODUCT_ANALYTICS_SURFACE_IDS.PopupActionBar,
      entrypoint: PRODUCT_ANALYTICS_ENTRYPOINTS.Popup,
    })
  })
})
