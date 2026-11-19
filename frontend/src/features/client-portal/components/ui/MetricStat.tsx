import React from "react";

interface MetricStatProps {
  label: string;
  value: number | string;
  unit?: string;
  description?: string;
  badge?: React.ReactNode;
  icon?: React.ReactNode;
  trend?: {
    value: string;
    isPositive?: boolean;
  };
  onClick?: () => void;
  className?: string;
}

export const MetricStat: React.FC<MetricStatProps> = ({
  label,
  value,
  unit,
  description,
  badge,
  icon,
  trend,
  onClick,
  className = "",
}) => {
  return (
    <div
      onClick={onClick}
      className={`group flex flex-col justify-between rounded-xl p-4 transition-all ${
        onClick
          ? "cursor-pointer hover:bg-slate-50/80 active:bg-slate-100"
          : ""
      } ${className}`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-2xs font-bold uppercase tracking-wider text-slate-500 truncate">
          {label}
        </span>
        <div className="flex items-center gap-1.5 shrink-0">
          {badge}
          {icon}
        </div>
      </div>

      <div className="mt-3 flex items-baseline gap-2">
        <span className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 tabular-nums">
          {value}
        </span>
        {unit && (
          <span className="text-xs font-semibold text-slate-500">
            {unit}
          </span>
        )}
      </div>

      {(description || trend) && (
        <div className="mt-2 flex items-center justify-between text-2xs text-slate-500">
          {description && <span className="truncate">{description}</span>}
          {trend && (
            <span
              className={`font-semibold shrink-0 ${
                trend.isPositive ? "text-emerald-600" : "text-slate-500"
              }`}
            >
              {trend.value}
            </span>
          )}
        </div>
      )}
    </div>
  );
};
