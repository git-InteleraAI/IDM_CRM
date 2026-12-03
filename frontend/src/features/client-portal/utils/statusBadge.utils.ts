import type {
  LeadResponseValue,
  WorkflowStatus,
} from "../types/clientPortal.types.ts";

export interface StatusBadgeColors {
  backgroundColor: string;
  color: string;
}

export const NEUTRAL_STATUS_COLORS: StatusBadgeColors = {
  backgroundColor: "#F1F5F9",
  color: "#475569",
};

export const LEAD_RESPONSE_COLOR_MAP: Record<
  LeadResponseValue,
  StatusBadgeColors
> = {
  converted: { backgroundColor: "#DCFCE7", color: "#15803D" },
  interested: { backgroundColor: "#DBEAFE", color: "#1D4ED8" },
  not_interested: { backgroundColor: "#FEE2E2", color: "#DC2626" },
  call_back_required: { backgroundColor: "#FEF3C7", color: "#B45309" },
  no_response: { backgroundColor: "#F3E8FF", color: "#7E22CE" },
  not_contacted: { backgroundColor: "#F1F5F9", color: "#475569" },
  invalid_contact: { backgroundColor: "#FFEDD5", color: "#C2410C" },
};

export const WORKFLOW_STATUS_COLOR_MAP: Record<
  WorkflowStatus,
  StatusBadgeColors
> = {
  pending: { backgroundColor: "#FEF3C7", color: "#B45309" },
  followed_up: { backgroundColor: "#DBEAFE", color: "#1D4ED8" },
  completed: { backgroundColor: "#DCFCE7", color: "#15803D" },
};

function normalizeStatusKey(value?: string | null): string {
  if (!value) return "";
  return value.trim().toLowerCase().replace(/[\s-]+/g, "_");
}

/**
 * Resolves exact background and text colours for a lead response value or label.
 */
export function resolveLeadResponseColors(
  value?: string | null
): StatusBadgeColors {
  const key = normalizeStatusKey(value);
  if (key in LEAD_RESPONSE_COLOR_MAP) {
    return LEAD_RESPONSE_COLOR_MAP[key as LeadResponseValue];
  }
  return NEUTRAL_STATUS_COLORS;
}

/**
 * Resolves exact background and text colours for a workflow status value or label.
 */
export function resolveWorkflowStatusColors(
  value?: string | null
): StatusBadgeColors {
  const key = normalizeStatusKey(value);
  if (key in WORKFLOW_STATUS_COLOR_MAP) {
    return WORKFLOW_STATUS_COLOR_MAP[key as WorkflowStatus];
  }
  return NEUTRAL_STATUS_COLORS;
}
