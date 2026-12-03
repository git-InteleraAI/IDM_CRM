import React from "react";
import {
  resolveLeadResponseColors,
  resolveWorkflowStatusColors,
} from "../../utils/statusBadge.utils.ts";

export type BadgeVariant =
  | "emerald" // success, active, completed, published
  | "blue" // primary, approved, call_back
  | "purple" // reels, feature
  | "amber" // in review, pending, warning
  | "rose" // high priority, target, error
  | "slate"; // neutral, draft, editing

interface StatusBadgeProps {
  label: string;
  variant?: BadgeVariant;
  size?: "sm" | "md";
  dot?: boolean;
  className?: string;
}

const VARIANT_STYLES: Record<BadgeVariant, { bg: string; text: string; border: string; dot: string }> = {
  emerald: {
    bg: "bg-emerald-50",
    text: "text-emerald-700",
    border: "border-emerald-200/80",
    dot: "bg-emerald-500",
  },
  blue: {
    bg: "bg-blue-50",
    text: "text-blue-700",
    border: "border-blue-200/80",
    dot: "bg-blue-500",
  },
  purple: {
    bg: "bg-purple-50",
    text: "text-purple-700",
    border: "border-purple-200/80",
    dot: "bg-purple-500",
  },
  amber: {
    bg: "bg-amber-50",
    text: "text-amber-800",
    border: "border-amber-200/80",
    dot: "bg-amber-500",
  },
  rose: {
    bg: "bg-rose-50",
    text: "text-rose-700",
    border: "border-rose-200/80",
    dot: "bg-rose-500",
  },
  slate: {
    bg: "bg-slate-100",
    text: "text-slate-700",
    border: "border-slate-200",
    dot: "bg-slate-400",
  },
};

export const StatusBadge: React.FC<StatusBadgeProps> = ({
  label,
  variant = "slate",
  size = "sm",
  dot = false,
  className = "",
}) => {
  const styles = VARIANT_STYLES[variant] || VARIANT_STYLES.slate;
  const sizeClasses = size === "sm" ? "px-2 py-0.5 text-2xs" : "px-2.5 py-1 text-xs";

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border font-semibold tracking-wide ${styles.bg} ${styles.text} ${styles.border} ${sizeClasses} ${className}`}
    >
      {dot && <span className={`h-1.5 w-1.5 rounded-full ${styles.dot}`} />}
      {label}
    </span>
  );
};

interface LeadStatusBadgeProps {
  kind: "response" | "workflow";
  value?: string | null;
  label?: string | null;
  prefix?: string;
  className?: string;
}

export const LeadStatusBadge: React.FC<LeadStatusBadgeProps> = ({
  kind,
  value,
  label,
  prefix,
  className = "",
}) => {
  const colors =
    kind === "response"
      ? resolveLeadResponseColors(value)
      : resolveWorkflowStatusColors(value);
  const displayLabel = label ?? value ?? "";

  return (
    <span
      style={{
        backgroundColor: colors.backgroundColor,
        color: colors.color,
      }}
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-3xs font-semibold leading-tight whitespace-nowrap sm:text-2xs ${className}`}
    >
      {prefix && <span className="font-medium opacity-80">{prefix}</span>}
      <span>{displayLabel}</span>
    </span>
  );
};
