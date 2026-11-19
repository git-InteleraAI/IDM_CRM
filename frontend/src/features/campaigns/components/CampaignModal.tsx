import { useState, type FormEvent } from "react";
import type { Client } from "../../clients/services/client.service";
import { syncService, type SheetVerificationResult } from "../../sync/services/sync.service";
import { campaignService } from "../services/campaign.service";
import type {
  Campaign,
  CampaignStatus,
} from "../types/campaign.types";

interface CampaignModalProps {
  clients: Client[];
  campaign: Campaign | null;
  onClose: () => void;
  onSaved: (campaign: Campaign) => void;
}

export default function CampaignModal({
  clients,
  campaign,
  onClose,
  onSaved,
}: CampaignModalProps) {
  const [clientId, setClientId] = useState(
    campaign?.client_id ??
      clients.find((client) => client.status === "active")?.id ??
      ""
  );
  const [name, setName] = useState(campaign?.name ?? "");
  const [sheetUrl, setSheetUrl] = useState(
    campaign?.sheet_url ?? ""
  );
  const [worksheetGid, setWorksheetGid] = useState(
    campaign?.worksheet_gid ?? ""
  );
  const [interval, setInterval] = useState(
    String(campaign?.sync_interval_minutes ?? 30)
  );
  const [status, setStatus] = useState<CampaignStatus>(
    campaign?.status ?? "draft"
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [verificationResult, setVerificationResult] =
    useState<SheetVerificationResult | null>(null);
  const [verificationError, setVerificationError] = useState<string | null>(
    null
  );

  const handleTestConnection = async () => {
    if (!sheetUrl.trim()) {
      setVerificationError("Please enter a Google Sheets URL first.");
      setVerificationResult(null);
      return;
    }

    try {
      setVerifying(true);
      setVerificationError(null);
      const result = await syncService.verifySpreadsheet(sheetUrl.trim());
      setVerificationResult(result);
      if (result.selected_gid && !worksheetGid) {
        setWorksheetGid(result.selected_gid);
      }
    } catch (err) {
      setVerificationResult(null);
      setVerificationError(
        err instanceof Error
          ? err.message
          : "Spreadsheet connection test failed."
      );
    } finally {
      setVerifying(false);
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!clientId) {
      setError("Please select a client.");
      return;
    }

    if (!name.trim()) {
      setError("Campaign name is required.");
      return;
    }

    const intervalValue = Number(interval);

    if (
      !Number.isInteger(intervalValue) ||
      intervalValue < 5 ||
      intervalValue > 1440
    ) {
      setError("Sync interval must be between 5 and 1440 minutes.");
      return;
    }

    if (
      status === "active" &&
      verificationResult &&
      !verificationResult.valid_headers
    ) {
      setError(
        `Cannot activate campaign: Missing required headers: ${verificationResult.missing_headers.join(
          ", "
        )}`
      );
      return;
    }

    try {
      setSubmitting(true);
      setError(null);

      const details = campaignService.extractSpreadsheetDetails(sheetUrl);

      const input = {
        client_id: clientId,
        name: name.trim(),
        status,
        sheet_url: sheetUrl.trim(),
        spreadsheet_id: details.spreadsheetId,
        worksheet_gid: worksheetGid.trim() || details.worksheetGid,
        sync_interval_minutes: intervalValue,
      };

      const savedCampaign = campaign
        ? await campaignService.updateCampaign(campaign.id, input)
        : await campaignService.createCampaign(input);

      onSaved(savedCampaign);
      onClose();
    } catch (err) {
      console.error("Failed to save campaign:", err);

      setError(
        err instanceof Error
          ? err.message
          : "Unable to save campaign. Please try again."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const activeClients = clients.filter(
    (client) => client.status === "active"
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[#292929]/50 backdrop-blur-xs p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !submitting) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="campaign-modal-title"
        className="my-auto w-full max-w-2xl rounded-2xl bg-[#FFFFFF] p-6 shadow-xl border border-[#E7E2DA]"
      >
        <div className="mb-6">
          <h2
            id="campaign-modal-title"
            className="text-xl font-semibold text-[#292929]"
          >
            {campaign ? "Edit Campaign" : "Create New Campaign"}
          </h2>
          <p className="mt-1 text-sm text-[#77716A]">
            Configure a client campaign and its Google Spreadsheet.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label
              htmlFor="campaign-client"
              className="mb-2 block text-sm font-medium text-[#292929]"
            >
              Select Client
            </label>

            <select
              id="campaign-client"
              value={clientId}
              onChange={(event) => setClientId(event.target.value)}
              disabled={submitting || Boolean(campaign)}
              required
              className="w-full rounded-lg border border-[#E7E2DA] bg-white px-4 py-2.5 text-sm text-[#292929] outline-none transition focus:border-[#B5090B] focus:ring-1 focus:ring-[#B5090B]"
            >
              <option value="">Choose a client</option>
              {activeClients.map((client) => (
                <option key={client.id} value={client.id}>
                  {client.name}
                </option>
              ))}
            </select>
            {campaign && (
              <p className="mt-1 text-xs text-[#77716A]">
                Client assignment cannot be changed after creation.
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="campaign-name"
              className="mb-2 block text-sm font-medium text-[#292929]"
            >
              Campaign Name
            </label>
            <input
              id="campaign-name"
              type="text"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="e.g. November Lead Generation"
              required
              disabled={submitting}
              className="w-full rounded-lg border border-[#E7E2DA] bg-white px-4 py-2.5 text-sm text-[#292929] outline-none transition focus:border-[#B5090B] focus:ring-1 focus:ring-[#B5090B] placeholder:text-[#77716A]"
            />
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <label
                htmlFor="campaign-sheet-url"
                className="block text-sm font-medium text-[#292929]"
              >
                Google Sheets URL
              </label>
              <button
                type="button"
                onClick={() => void handleTestConnection()}
                disabled={submitting || verifying || !sheetUrl.trim()}
                className="rounded-lg border border-[#B5090B]/30 bg-[#FBF2F2] px-2.5 py-1 text-xs font-semibold text-[#B5090B] hover:bg-[#FBF2F2]/80 disabled:cursor-not-allowed disabled:opacity-50 transition cursor-pointer"
              >
                {verifying ? "Testing..." : "Test Connection"}
              </button>
            </div>
            <input
              id="campaign-sheet-url"
              type="url"
              value={sheetUrl}
              onChange={(event) => {
                setSheetUrl(event.target.value);
                setVerificationResult(null);
                setVerificationError(null);
              }}
              placeholder="https://docs.google.com/spreadsheets/d/..."
              required
              disabled={submitting}
              className="w-full rounded-lg border border-[#E7E2DA] bg-white px-4 py-2.5 text-sm text-[#292929] outline-none transition focus:border-[#B5090B] focus:ring-1 focus:ring-[#B5090B] placeholder:text-[#77716A]"
            />
            <p className="mt-1 text-xs text-[#77716A]">
              One spreadsheet URL represents one portal campaign.
            </p>

            {verificationError && (
              <div className="mt-2 rounded-lg border border-[#B5090B]/30 bg-[#B5090B]/10 p-2.5 text-xs text-[#B5090B]">
                <strong>Connection Error:</strong> {verificationError}
              </div>
            )}

            {verificationResult && (
              <div
                className={`mt-2 rounded-lg p-2.5 text-xs border ${
                  verificationResult.valid_headers
                    ? "bg-[#16845B]/10 border-[#16845B]/30 text-[#16845B]"
                    : "bg-[#D99127]/10 border-[#D99127]/30 text-[#D99127]"
                }`}
              >
                <p className="font-semibold">
                  ✓ Connected to &quot;{verificationResult.spreadsheet_title}&quot; (
                  {verificationResult.selected_worksheet})
                </p>
                <p className="mt-1">
                  Rows detected: {verificationResult.total_rows_including_header}
                </p>
                {verificationResult.valid_headers ? (
                  <p className="mt-1 font-medium">
                    ✓ All required columns present: id, full_name, phone_number,
                    email, created_time
                  </p>
                ) : (
                  <p className="mt-1 font-medium">
                    ⚠ Missing required columns:{" "}
                    {verificationResult.missing_headers.join(", ")}
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label
                htmlFor="campaign-gid"
                className="mb-2 block text-sm font-medium text-[#292929]"
              >
                Worksheet GID (Optional)
              </label>
              <input
                id="campaign-gid"
                type="text"
                value={worksheetGid}
                onChange={(event) => setWorksheetGid(event.target.value)}
                placeholder="e.g. 0"
                disabled={submitting}
                className="w-full rounded-lg border border-[#E7E2DA] bg-white px-4 py-2.5 text-sm text-[#292929] outline-none transition focus:border-[#B5090B] focus:ring-1 focus:ring-[#B5090B] placeholder:text-[#77716A]"
              />
              <p className="mt-1 text-xs text-[#77716A]">
                Automatically extracted from URL when available.
              </p>
            </div>

            <div>
              <label
                htmlFor="campaign-interval"
                className="mb-2 block text-sm font-medium text-[#292929]"
              >
                Sync Interval (Minutes)
              </label>
              <input
                id="campaign-interval"
                type="number"
                min="5"
                max="1440"
                step="1"
                value={interval}
                onChange={(event) => setInterval(event.target.value)}
                required
                disabled={submitting}
                className="w-full rounded-lg border border-[#E7E2DA] bg-white px-4 py-2.5 text-sm text-[#292929] outline-none transition focus:border-[#B5090B] focus:ring-1 focus:ring-[#B5090B]"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="campaign-status"
              className="mb-2 block text-sm font-medium text-[#292929]"
            >
              Campaign Status
            </label>
            <select
              id="campaign-status"
              value={status}
              onChange={(event) =>
                setStatus(event.target.value as CampaignStatus)
              }
              disabled={submitting}
              className="w-full rounded-lg border border-[#E7E2DA] bg-white px-4 py-2.5 text-sm text-[#292929] outline-none transition focus:border-[#B5090B] focus:ring-1 focus:ring-[#B5090B] cursor-pointer"
            >
              <option value="draft">Draft</option>
              <option value="active">Active</option>
              {campaign && <option value="completed">Completed</option>}
            </select>
          </div>

          {error && (
            <div className="rounded-lg border border-[#B5090B]/30 bg-[#B5090B]/10 p-3 text-sm text-[#B5090B]">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-3 border-t border-[#E7E2DA] pt-5">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="rounded-lg border border-[#E7E2DA] bg-white px-4 py-2 text-sm font-medium text-[#292929] hover:bg-[#F3EFE8] transition cursor-pointer"
            >
              Cancel
            </button>

            <button
              type="submit"
              disabled={submitting || activeClients.length === 0}
              className="rounded-lg bg-[#B5090B] px-5 py-2 text-sm font-semibold text-white shadow-xs hover:bg-[#960709] disabled:cursor-not-allowed disabled:opacity-60 transition cursor-pointer"
            >
              {submitting
                ? "Saving..."
                : campaign
                  ? "Save Changes"
                  : "Create Campaign"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
