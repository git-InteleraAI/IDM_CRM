export interface AdminNavigationItem {
  name: string;
  path: string;
  icon: string;
  end: boolean;
}

export const ADMIN_NAVIGATION_ITEMS: AdminNavigationItem[] = [
  {
    name: "Dashboard",
    path: "/admin",
    icon: "▦",
    end: true,
  },
  {
    name: "Campaign Management",
    path: "/admin/campaigns",
    icon: "▣",
    end: false,
  },
  {
    name: "Lead Management",
    path: "/admin/leads",
    icon: "☷",
    end: false,
  },
];
