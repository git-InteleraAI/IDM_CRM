import { useState, type ChangeEvent } from "react";
import {
  calendarService,
  type CalendarImportPreview,
  type CalendarImportPreviewRow,
  type CalendarImportResult,
  type ConfirmedCalendarImportItem,
} from "../services/calendar.service";

interface ExcelCalendarImportModalProps {
  clientId: string;
  onClose: () => void;
  onImportCompleted: () => void;
}

type FilterTab = "all" | "insert" | "update" | "skip" | "ambiguous";

const EVENT_TYPES = [
  { value: "shoot", label: "Shoot" },
  { value: "editing", label: "Editing" },
  { value: "video_uploaded", label: "Video Uploaded" },
  { value: "campaign_launch", label: "Campaign Launch" },
  { value: "holiday", label: "Holiday" },
  { value: "other", label: "Other" },
];

function formatDateDisplay(isoDate: string): string {
  try {
    const [y, m, d] = isoDate.split("-").map(Number);
    if (!y || !m || !d) return isoDate;
    const dateObj = new Date(Date.UTC(y, m - 1, d));
    return dateObj.toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    });
  } catch {
    return isoDate;
  }
}

export function ExcelCalendarImportModal({
  clientId,
  onClose,
  onImportCompleted,
}: ExcelCalendarImportModalProps) {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [preview, setPreview] = useState<CalendarImportPreview | null>(null);
  const [editableItems, setEditableItems] = useState<CalendarImportPreviewRow[]>([]);
  const [activeTab, setActiveTab] = useState<FilterTab>("all");
  const [result, setResult] = useState<CalendarImportResult | null>(null);

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    if (!file) return;

    if (!file.name.toLowerCase().endsWith(".xlsx")) {
      setError("Please select a valid Excel (.xlsx) file.");
      setSelectedFile(null);
      return;
    }

    if (file.size > 15 * 1024 * 1024) {
      setError("File size exceeds 15 MB limit.");
      setSelectedFile(null);
      return;
    }

    setError(null);
    setSelectedFile(file);
    setPreview(null);
    setEditableItems([]);
    setResult(null);
  };

  const handlePreview = async () => {
    if (!selectedFile) return;

    try {
      setLoading(true);
      setError(null);
      const data = await calendarService.previewCalendarImport(clientId, selectedFile);
      setPreview(data);
      // Initialize editable items from preview.items or concatenated list
      const items = data.items && data.items.length > 0
        ? data.items
        : [
            ...data.to_insert.map((r) => ({ ...r, included: true })),
            ...data.to_update.map((r) => ({ ...r, included: true })),
            ...data.to_skip.map((r) => ({ ...r, included: false })),
          ];
      setEditableItems(items);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to analyze Excel file."
      );
    } finally {
      setLoading(false);
    }
  };

  const handleToggleInclude = (index: number) => {
    setEditableItems((prev) =>
      prev.map((item, idx) =>
        idx === index ? { ...item, included: !item.included } : item
      )
    );
  };

  const handleToggleSelectAll = (select: boolean) => {
    setEditableItems((prev) =>
      prev.map((item) =>
        item.action === "skip" && select
          ? item // Keep manual protected skips unselected by default unless individually clicked
          : { ...item, included: select }
      )
    );
  };

  const handleFieldChange = (
    index: number,
    field: keyof CalendarImportPreviewRow,
    value: string
  ) => {
    setEditableItems((prev) =>
      prev.map((item, idx) =>
        idx === index ? { ...item, [field]: value } : item
      )
    );
  };

  const handleAmbiguitySelect = (index: number, chosenDate: string) => {
    setEditableItems((prev) =>
      prev.map((item, idx) =>
        idx === index
          ? {
              ...item,
              event_date: chosenDate,
              is_ambiguous: false, // user resolved
            }
          : item
      )
    );
  };

  const handleExecuteConfirmedImport = async () => {
    const included = editableItems.filter((item) => item.included);
    if (included.length === 0) {
      setError("Please select at least one event to import.");
      return;
    }

    try {
      setLoading(true);
      setError(null);
      const payloadItems: ConfirmedCalendarImportItem[] = editableItems.map((item) => ({
        event_date: item.event_date,
        title: item.title.trim(),
        event_type: item.event_type || "other",
        description: item.description?.trim() || null,
        start_time: item.start_time || null,
        end_time: item.end_time || null,
        action: item.action,
        included: !!item.included,
        existing_id: item.existing_id || null,
        source_sheet: item.source_sheet || null,
        source_cell: item.source_cell || null,
      }));

      const res = await calendarService.executeConfirmedCalendarImport(clientId, payloadItems);
      setResult(res);
      onImportCompleted();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to execute calendar import."
      );
    } finally {
      setLoading(false);
    }
  };

  // Filter items for display tab
  const filteredItemsWithIndex = editableItems.map((item, index) => ({ item, index })).filter(
    ({ item }) => {
      if (activeTab === "insert") return item.action === "insert";
      if (activeTab === "update") return item.action === "update";
      if (activeTab === "skip") return item.action === "skip";
      if (activeTab === "ambiguous") return !!item.is_ambiguous;
      return true;
    }
  );

  const includedCount = editableItems.filter((i) => i.included).length;
  const ambiguousRemaining = editableItems.filter((i) => i.is_ambiguous).length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#292929]/50 backdrop-blur-xs p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !loading) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="excel-import-modal-title"
        className="w-full max-w-4xl max-h-[92vh] flex flex-col rounded-2xl bg-[#FFFFFF] p-6 shadow-2xl border border-[#E7E2DA]"
      >
        <div className="flex items-center justify-between border-b border-[#E7E2DA] pb-4">
          <div>
            <h2
              id="excel-import-modal-title"
              className="text-lg font-semibold text-[#292929]"
            >
              Intelligent Excel Calendar Import
            </h2>
            <p className="mt-0.5 text-xs text-[#77716A]">
              Auto-detects calendar grids, flat tables & matrices. Preserves manual events and updates matching imported schedules.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="rounded-lg p-2 text-[#77716A] hover:bg-[#F3EFE8] hover:text-[#292929] transition cursor-pointer"
          >
            ✕
          </button>
        </div>

        {/* Success screen */}
        {result ? (
          <div className="py-8 text-center space-y-4 my-auto">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#16845B]/10 text-[#16845B] text-2xl font-bold">
              ✓
            </div>
            <h3 className="text-base font-semibold text-[#292929]">
              Calendar Merge Completed Successfully
            </h3>
            <p className="text-xs text-[#77716A] max-w-md mx-auto">
              Your calendar workbook has been processed and merged into the client's live schedule.
            </p>

            <div className="grid grid-cols-4 gap-3 max-w-md mx-auto pt-2">
              <div className="rounded-xl bg-[#16845B]/10 p-3 text-center border border-[#16845B]/30">
                <span className="text-2xs font-semibold uppercase tracking-wider text-[#16845B]">
                  Inserted
                </span>
                <p className="mt-1 text-xl font-semibold text-[#16845B]">
                  {result.inserted}
                </p>
              </div>
              <div className="rounded-xl bg-[#3567A8]/10 p-3 text-center border border-[#3567A8]/30">
                <span className="text-2xs font-semibold uppercase tracking-wider text-[#3567A8]">
                  Updated
                </span>
                <p className="mt-1 text-xl font-semibold text-[#3567A8]">
                  {result.updated}
                </p>
              </div>
              <div className="rounded-xl bg-[#D99127]/10 p-3 text-center border border-[#D99127]/30">
                <span className="text-2xs font-semibold uppercase tracking-wider text-[#D99127]">
                  Skipped / Protected
                </span>
                <p className="mt-1 text-xl font-semibold text-[#D99127]">
                  {result.skipped}
                </p>
              </div>
              <div className="rounded-xl bg-[#F3EFE8] p-3 text-center border border-[#E7E2DA]">
                <span className="text-2xs font-semibold uppercase tracking-wider text-[#77716A]">
                  Invalid
                </span>
                <p className="mt-1 text-xl font-semibold text-[#292929]">
                  {result.invalid}
                </p>
              </div>
            </div>

            <div className="pt-4">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg bg-[#292929] px-6 py-2.5 text-sm font-semibold text-white hover:bg-black transition cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <div className="flex-1 flex flex-col overflow-hidden mt-4 space-y-4">
            {/* File Upload Box */}
            <div className="flex items-center justify-between gap-3 bg-[#F3EFE8] p-3 rounded-xl border border-[#E7E2DA]">
              <div className="flex-1">
                <label
                  htmlFor="calendar-excel-upload"
                  className="block text-2xs font-semibold uppercase tracking-wider text-[#77716A] mb-1"
                >
                  Upload Excel Calendar (.xlsx)
                </label>
                <input
                  id="calendar-excel-upload"
                  type="file"
                  accept=".xlsx"
                  disabled={loading}
                  onChange={handleFileChange}
                  className="w-full text-xs text-[#292929] file:mr-3 file:rounded-lg file:border-0 file:bg-[#FBF2F2] file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-[#B5090B] hover:file:bg-[#FBF2F2]/80"
                />
              </div>
              {selectedFile && !preview && (
                <button
                  type="button"
                  onClick={() => void handlePreview()}
                  disabled={loading}
                  className="shrink-0 rounded-lg bg-[#B5090B] px-4 py-2 text-xs font-semibold text-white hover:bg-[#960709] disabled:opacity-60 transition cursor-pointer"
                >
                  {loading ? "Analyzing Workbook..." : "Analyze & Preview"}
                </button>
              )}
            </div>

            {error && (
              <div className="rounded-xl bg-[#B5090B]/10 p-3 text-xs text-[#B5090B] border border-[#B5090B]/30">
                <div className="font-semibold">Notice / Error:</div>
                <div className="mt-0.5 whitespace-pre-wrap">
                  {typeof error === "string" ? error : JSON.stringify(error)}
                </div>
              </div>
            )}

            {/* Workbook Analysis & Preview */}
            {preview && (
              <div className="flex-1 flex flex-col overflow-hidden space-y-3">
                {/* Workbook & Layout Meta */}
                <div className="flex flex-wrap items-center justify-between gap-2 bg-[#F3EFE8] p-2.5 rounded-lg border border-[#E7E2DA] text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-[#292929]">Workbook:</span>
                    <span className="text-[#292929] font-medium">{preview.workbook_name}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-[#292929]">Sheets:</span>
                    <div className="flex gap-1.5 flex-wrap">
                      {preview.sheets_detected.map((sh) => (
                        <span
                          key={sh}
                          className="inline-flex items-center gap-1 rounded bg-white px-2 py-0.5 text-2xs font-semibold text-[#292929] border border-[#E7E2DA]"
                        >
                          {sh}
                          <span className="text-2xs text-[#77716A] font-normal">
                            ({preview.layouts_detected[sh] || "Detected"})
                          </span>
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Validation errors notice if present */}
                {preview.errors && preview.errors.length > 0 && (
                  <div className="rounded-xl bg-[#D99127]/10 p-3 border border-[#D99127]/30 space-y-1">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-[#D99127]">
                      <span>Validation Notices ({preview.errors.length} skipped):</span>
                    </div>
                    <ul className="space-y-0.5 text-2xs text-[#D99127] list-disc pl-4">
                      {preview.errors.slice(0, 5).map((err, idx) => (
                        <li key={idx}>
                          {err.source_sheet ? `[${err.source_sheet}] ` : ""}
                          {err.source_cell ? `Cell ${err.source_cell}: ` : err.row ? `Row ${err.row}: ` : ""}
                          {err.message || String(err)}
                          {err.field ? ` (${err.field})` : ""}
                        </li>
                      ))}
                      {preview.errors.length > 5 && (
                        <li className="italic text-[#D99127]/80">
                          ...and {preview.errors.length - 5} more skipped entries.
                        </li>
                      )}
                    </ul>
                  </div>
                )}

                {/* Counter Metric Chips / Filter Tabs */}
                <div className="flex items-center justify-between gap-2 border-b border-[#E7E2DA] pb-2">
                  <div className="flex gap-1.5 overflow-x-auto text-xs">
                    <button
                      type="button"
                      onClick={() => setActiveTab("all")}
                      className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                        activeTab === "all"
                          ? "bg-[#292929] text-white"
                          : "bg-[#F3EFE8] text-[#77716A] hover:bg-[#E7E2DA] hover:text-[#292929]"
                      }`}
                    >
                      All Events ({editableItems.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab("insert")}
                      className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                        activeTab === "insert"
                          ? "bg-[#16845B] text-white"
                          : "bg-[#16845B]/10 text-[#16845B] hover:bg-[#16845B]/20"
                      }`}
                    >
                      New (+{preview.to_insert_count})
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab("update")}
                      className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                        activeTab === "update"
                          ? "bg-[#3567A8] text-white"
                          : "bg-[#3567A8]/10 text-[#3567A8] hover:bg-[#3567A8]/20"
                      }`}
                    >
                      Update (~{preview.to_update_count})
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab("skip")}
                      className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                        activeTab === "skip"
                          ? "bg-[#D99127] text-white"
                          : "bg-[#D99127]/10 text-[#D99127] hover:bg-[#D99127]/20"
                      }`}
                    >
                      Protected ({preview.to_skip_count})
                    </button>
                    {preview.ambiguous_count > 0 && (
                      <button
                        type="button"
                        onClick={() => setActiveTab("ambiguous")}
                        className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors flex items-center gap-1 cursor-pointer ${
                          activeTab === "ambiguous"
                            ? "bg-[#B5090B] text-white"
                            : "bg-[#B5090B]/10 text-[#B5090B] hover:bg-[#B5090B]/20"
                        }`}
                      >
                        <span>Ambiguous Dates</span>
                        <span className="rounded-full bg-[#B5090B]/20 px-1.5 py-0.2 text-2xs font-bold text-[#B5090B]">
                          {ambiguousRemaining}
                        </span>
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleToggleSelectAll(true)}
                      className="text-2xs text-[#B5090B] hover:underline font-semibold cursor-pointer"
                    >
                      Select All
                    </button>
                    <span className="text-[#E7E2DA]">|</span>
                    <button
                      type="button"
                      onClick={() => handleToggleSelectAll(false)}
                      className="text-2xs text-[#77716A] hover:underline cursor-pointer"
                    >
                      Deselect All
                    </button>
                  </div>
                </div>

                {/* Ambiguity notice banner if any remaining */}
                {ambiguousRemaining > 0 && (
                  <div className="flex items-center gap-2 rounded-lg bg-[#D99127]/10 px-3 py-2 text-xs text-[#D99127] border border-[#D99127]/30">
                    <span className="font-semibold">Notice:</span>
                    <span>
                      {ambiguousRemaining} date(s) can be interpreted as either DD/MM or MM/DD. Please verify or pick the correct date from the candidate dropdowns below.
                    </span>
                  </div>
                )}

                {/* Editable Preview Table */}
                <div className="flex-1 overflow-y-auto border border-[#E7E2DA] rounded-xl min-h-[200px]">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-[#F3EFE8] text-[#77716A] font-semibold sticky top-0 border-b border-[#E7E2DA] z-10">
                      <tr>
                        <th className="px-3 py-2 w-10 text-center">Inc.</th>
                        <th className="px-3 py-2 w-44">Date</th>
                        <th className="px-3 py-2 min-w-[180px]">Activity Title</th>
                        <th className="px-3 py-2 w-36">Event Type</th>
                        <th className="px-3 py-2 min-w-[140px]">Description</th>
                        <th className="px-3 py-2 w-28">Source</th>
                        <th className="px-3 py-2 w-24">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E7E2DA]">
                      {filteredItemsWithIndex.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="px-4 py-8 text-center text-[#77716A]">
                            No events match the selected filter.
                          </td>
                        </tr>
                      ) : (
                        filteredItemsWithIndex.map(({ item, index }) => (
                          <tr
                            key={item.id || index}
                            className={`hover:bg-[#F3EFE8]/50 transition-colors ${
                              !item.included ? "opacity-60 bg-[#F3EFE8]/30" : ""
                            }`}
                          >
                            {/* Included Checkbox */}
                            <td className="px-3 py-2 text-center">
                              <input
                                type="checkbox"
                                checked={!!item.included}
                                onChange={() => handleToggleInclude(index)}
                                className="h-4 w-4 rounded border-[#E7E2DA] text-[#B5090B] focus:ring-[#B5090B] cursor-pointer accent-[#B5090B]"
                              />
                            </td>

                            {/* Date (with Ambiguity Dropdown if flagged) */}
                            <td className="px-3 py-2">
                              {item.is_ambiguous && item.ambiguity_options && item.ambiguity_options.length > 1 ? (
                                <div className="space-y-1">
                                  <div className="flex items-center gap-1">
                                    <span className="rounded bg-[#B5090B]/10 px-1.5 py-0.5 text-3xs font-semibold text-[#B5090B] uppercase">
                                      Ambiguous
                                    </span>
                                  </div>
                                  <select
                                    value={item.event_date}
                                    onChange={(e) => handleAmbiguitySelect(index, e.target.value)}
                                    className="w-full rounded border border-[#B5090B]/40 bg-[#B5090B]/10 px-2 py-1 text-xs text-[#292929] font-medium focus:border-[#B5090B] focus:outline-none"
                                  >
                                    {item.ambiguity_options.map((opt) => (
                                      <option key={opt} value={opt}>
                                        {formatDateDisplay(opt)} ({opt})
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              ) : (
                                <input
                                  type="date"
                                  value={item.event_date}
                                  onChange={(e) => handleFieldChange(index, "event_date", e.target.value)}
                                  className="w-full rounded border border-[#E7E2DA] bg-white px-2 py-1 text-xs text-[#292929] font-medium focus:border-[#B5090B] focus:outline-none"
                                />
                              )}
                            </td>

                            {/* Activity Title (Editable) */}
                            <td className="px-3 py-2">
                              <input
                                type="text"
                                value={item.title}
                                onChange={(e) => handleFieldChange(index, "title", e.target.value)}
                                className="w-full rounded border border-[#E7E2DA] bg-white px-2 py-1 text-xs text-[#292929] focus:border-[#B5090B] focus:outline-none"
                              />
                            </td>

                            {/* Event Type (Dropdown) */}
                            <td className="px-3 py-2">
                              <select
                                value={item.event_type}
                                onChange={(e) => handleFieldChange(index, "event_type", e.target.value)}
                                className="w-full rounded border border-[#E7E2DA] bg-white px-2 py-1 text-xs text-[#292929] focus:border-[#B5090B] focus:outline-none"
                              >
                                {EVENT_TYPES.map((t) => (
                                  <option key={t.value} value={t.value}>
                                    {t.label}
                                  </option>
                                ))}
                              </select>
                            </td>

                            {/* Description (Editable) */}
                            <td className="px-3 py-2">
                              <input
                                type="text"
                                value={item.description || ""}
                                placeholder="Add notes..."
                                onChange={(e) => handleFieldChange(index, "description", e.target.value)}
                                className="w-full rounded border border-[#E7E2DA] bg-white px-2 py-1 text-xs text-[#292929] focus:border-[#B5090B] focus:outline-none placeholder:text-[#77716A]"
                              />
                            </td>

                            {/* Source Cell / Sheet */}
                            <td className="px-3 py-2 text-2xs text-[#77716A]">
                              <div className="truncate max-w-[110px]" title={`${item.source_sheet}:${item.source_cell}`}>
                                <span className="font-semibold text-[#292929]">{item.source_sheet}</span>
                                {item.source_cell && (
                                  <span className="text-[#B5090B] ml-1">[{item.source_cell}]</span>
                                )}
                              </div>
                            </td>

                            {/* Action Badge */}
                            <td className="px-3 py-2">
                              <span
                                title={item.reason}
                                className={`inline-block rounded px-2 py-0.5 text-2xs font-semibold uppercase tracking-wider ${
                                  item.action === "insert"
                                    ? "bg-[#16845B]/10 text-[#16845B]"
                                    : item.action === "update"
                                    ? "bg-[#3567A8]/10 text-[#3567A8]"
                                    : "bg-[#D99127]/10 text-[#D99127]"
                                }`}
                              >
                                {item.action}
                              </span>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Footer Controls */}
                <div className="flex items-center justify-between border-t border-[#E7E2DA] pt-3">
                  <div className="text-xs text-[#77716A]">
                    <strong className="text-[#292929]">{includedCount}</strong> of{" "}
                    <strong>{editableItems.length}</strong> event(s) selected for merge.
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={onClose}
                      disabled={loading}
                      className="rounded-lg border border-[#E7E2DA] bg-white px-4 py-2 text-xs font-medium text-[#292929] hover:bg-[#F3EFE8] transition cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleExecuteConfirmedImport()}
                      disabled={loading || includedCount === 0}
                      className="rounded-lg bg-[#16845B] px-5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-[#126b4a] disabled:opacity-60 transition cursor-pointer"
                    >
                      {loading
                        ? "Merging Events..."
                        : `Confirm & Merge (${includedCount}) Events`}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
