export type ClientPortalNavTab = "dashboard" | "activity";

export interface ClientPortalNavItem {
  id: string;
  tabKey?: ClientPortalNavTab;
  label: string;
  isFunctional: boolean;
}

export const CLIENT_PORTAL_NAV_ITEMS: ClientPortalNavItem[] = [
  {
    id: "dashboard",
    tabKey: "dashboard",
    label: "Dashboard",
    isFunctional: true,
  },
  {
    id: "activity",
    tabKey: "activity",
    label: "Activity",
    isFunctional: true,
  },
  {
    id: "invoices",
    label: "Invoices",
    isFunctional: false,
  },
];
