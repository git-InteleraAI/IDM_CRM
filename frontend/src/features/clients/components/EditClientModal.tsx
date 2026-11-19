import { useEffect, useState, type FormEvent } from "react";
import {
  clientService,
  type Client,
} from "../services/client.service";

interface EditClientModalProps {
  client: Client;
  onClose: () => void;
  onClientUpdated: (client: Client) => void;
}

export default function EditClientModal({
  client,
  onClose,
  onClientUpdated,
}: EditClientModalProps) {
  const [name, setName] = useState(client.name || "");
  const [businessName, setBusinessName] = useState(client.business_name || "");
  const [location, setLocation] = useState(client.location || "");
  const [contactNumber, setContactNumber] = useState(client.contact_number || "");
  const [reelsCommitment, setReelsCommitment] = useState(
    client.monthly_reels_commitment ?? 0
  );
  const [postsCommitment, setPostsCommitment] = useState(
    client.monthly_posts_commitment ?? 0
  );
  const [status, setStatus] = useState<"active" | "inactive">(
    client.status || "active"
  );
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const handleLogoChange = (file: File | null) => {
    if (!file) return;

    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      setError("Only PNG, JPG, JPEG and WebP images are allowed.");
      return;
    }

    if (file.size > 2 * 1024 * 1024) {
      setError("Logo file size must not exceed 2 MB.");
      return;
    }

    setError(null);
    setLogoFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const trimmedName = name.trim();
    if (trimmedName.length < 2 || trimmedName.length > 150) {
      setError("Client name must be between 2 and 150 characters.");
      return;
    }

    const trimmedBusiness = businessName.trim();
    if (trimmedBusiness.length < 2 || trimmedBusiness.length > 200) {
      setError("Business name must be between 2 and 200 characters.");
      return;
    }

    const trimmedLocation = location.trim();
    if (trimmedLocation.length < 2 || trimmedLocation.length > 500) {
      setError("Location must be between 2 and 500 characters.");
      return;
    }

    const trimmedContact = contactNumber.trim();
    if (trimmedContact.length < 7 || trimmedContact.length > 30) {
      setError("Contact number must be between 7 and 30 characters.");
      return;
    }

    const parsedReels = Number(reelsCommitment);
    if (Number.isNaN(parsedReels) || parsedReels < 0) {
      setError("Monthly Reels commitment must be a non-negative number.");
      return;
    }

    const parsedPosts = Number(postsCommitment);
    if (Number.isNaN(parsedPosts) || parsedPosts < 0) {
      setError("Monthly Posts commitment must be a non-negative number.");
      return;
    }

    const previousLogoUrl = client.logo_url;
    let newLogoUrl: string | null = null;

    try {
      setSubmitting(true);
      setError(null);

      let targetLogoUrl = previousLogoUrl;

      if (logoFile) {
        newLogoUrl = await clientService.uploadClientLogo(logoFile);
        targetLogoUrl = newLogoUrl;
      }

      const updatedClient = await clientService.updateClient(client.id, {
        name: trimmedName,
        business_name: trimmedBusiness,
        location: trimmedLocation,
        contact_number: trimmedContact,
        monthly_reels_commitment: parsedReels,
        monthly_posts_commitment: parsedPosts,
        status,
        logo_url: targetLogoUrl,
      });

      // Confirm update succeeded and new logo is committed
      onClientUpdated(updatedClient);

      // Clean up previous logo ONLY after successful confirmation of the new logo
      if (newLogoUrl && previousLogoUrl && newLogoUrl !== previousLogoUrl) {
        void clientService.deleteClientLogo(previousLogoUrl).catch((cleanupErr) => {
          console.warn("Could not delete previous logo after update:", cleanupErr);
        });
      }
    } catch (err) {
      console.error("Failed to update client:", err);

      // If database update failed and we uploaded a new logo, delete the unreferenced new logo
      if (newLogoUrl) {
        await clientService.deleteClientLogo(newLogoUrl).catch(() => {});
      }

      setError(
        err instanceof Error
          ? err.message
          : "Unable to update client. Please try again."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#292929]/50 backdrop-blur-xs p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !submitting) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-client-title"
        className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl bg-[#FFFFFF] p-6 shadow-xl border border-[#E7E2DA]"
      >
        <div className="flex items-center justify-between border-b border-[#E7E2DA] pb-4">
          <div>
            <h2
              id="edit-client-title"
              className="text-xl font-semibold text-[#292929]"
            >
              Edit Client Profile
            </h2>
            <p className="mt-1 text-sm text-[#77716A]">
              Update business details, commitments, status and branding.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="rounded-lg p-2 text-[#77716A] hover:bg-[#F3EFE8] hover:text-[#292929] transition cursor-pointer"
            aria-label="Close dialog"
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {/* Client & Business Names */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="edit-client-name"
                className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[#77716A]"
              >
                Client Contact Name *
              </label>
              <input
                id="edit-client-name"
                type="text"
                value={name}
                onChange={(event) => setName(event.target.value)}
                disabled={submitting}
                required
                className="w-full rounded-lg border border-[#E7E2DA] bg-white px-3 py-2 text-sm text-[#292929] outline-none transition focus:border-[#B5090B] focus:ring-1 focus:ring-[#B5090B]"
              />
            </div>

            <div>
              <label
                htmlFor="edit-business-name"
                className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[#77716A]"
              >
                Business / Company Name *
              </label>
              <input
                id="edit-business-name"
                type="text"
                value={businessName}
                onChange={(event) => setBusinessName(event.target.value)}
                disabled={submitting}
                required
                className="w-full rounded-lg border border-[#E7E2DA] bg-white px-3 py-2 text-sm text-[#292929] outline-none transition focus:border-[#B5090B] focus:ring-1 focus:ring-[#B5090B]"
              />
            </div>
          </div>

          {/* Location & Contact Number */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="edit-client-location"
                className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[#77716A]"
              >
                Business Location *
              </label>
              <input
                id="edit-client-location"
                type="text"
                value={location}
                onChange={(event) => setLocation(event.target.value)}
                disabled={submitting}
                required
                className="w-full rounded-lg border border-[#E7E2DA] bg-white px-3 py-2 text-sm text-[#292929] outline-none transition focus:border-[#B5090B] focus:ring-1 focus:ring-[#B5090B]"
              />
            </div>

            <div>
              <label
                htmlFor="edit-contact-number"
                className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[#77716A]"
              >
                Contact Number *
              </label>
              <input
                id="edit-contact-number"
                type="tel"
                value={contactNumber}
                onChange={(event) => setContactNumber(event.target.value)}
                disabled={submitting}
                required
                className="w-full rounded-lg border border-[#E7E2DA] bg-white px-3 py-2 text-sm text-[#292929] outline-none transition focus:border-[#B5090B] focus:ring-1 focus:ring-[#B5090B]"
              />
            </div>
          </div>

          {/* Monthly Commitments */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="edit-reels-commitment"
                className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[#77716A]"
              >
                Monthly Reels Target
              </label>
              <input
                id="edit-reels-commitment"
                type="number"
                min="0"
                value={reelsCommitment}
                onChange={(event) => setReelsCommitment(Number(event.target.value))}
                disabled={submitting}
                required
                className="w-full rounded-lg border border-[#E7E2DA] bg-white px-3 py-2 text-sm text-[#292929] outline-none transition focus:border-[#B5090B] focus:ring-1 focus:ring-[#B5090B]"
              />
            </div>

            <div>
              <label
                htmlFor="edit-posts-commitment"
                className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[#77716A]"
              >
                Monthly Posts Target
              </label>
              <input
                id="edit-posts-commitment"
                type="number"
                min="0"
                value={postsCommitment}
                onChange={(event) => setPostsCommitment(Number(event.target.value))}
                disabled={submitting}
                required
                className="w-full rounded-lg border border-[#E7E2DA] bg-white px-3 py-2 text-sm text-[#292929] outline-none transition focus:border-[#B5090B] focus:ring-1 focus:ring-[#B5090B]"
              />
            </div>
          </div>

          {/* Account Status */}
          <div>
            <label
              htmlFor="edit-client-status"
              className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[#77716A]"
            >
              Account Status *
            </label>
            <select
              id="edit-client-status"
              value={status}
              onChange={(event) =>
                setStatus(event.target.value as "active" | "inactive")
              }
              disabled={submitting}
              className="w-full rounded-lg border border-[#E7E2DA] bg-white px-3 py-2 text-sm text-[#292929] outline-none transition focus:border-[#B5090B] focus:ring-1 focus:ring-[#B5090B] cursor-pointer"
            >
              <option value="active">Active (Access Allowed)</option>
              <option value="inactive">Inactive (Access Suspended)</option>
            </select>
            <p className="mt-1 text-xs text-[#77716A]">
              Inactive clients cannot log in or trigger campaign syncs.
            </p>
          </div>

          {/* Client Logo */}
          <div className="border-t border-[#E7E2DA] pt-3">
            <label
              htmlFor="edit-client-logo"
              className="mb-2 block text-xs font-semibold uppercase tracking-wider text-[#77716A]"
            >
              Client Logo
            </label>

            <div className="flex items-center gap-4">
              {previewUrl || client.logo_url ? (
                <img
                  src={previewUrl || client.logo_url || ""}
                  alt="Client logo preview"
                  className="h-16 w-16 rounded-lg border border-[#E7E2DA] object-contain p-1 bg-white"
                />
              ) : (
                <div className="flex h-16 w-16 items-center justify-center rounded-lg bg-[#FBF2F2] text-xl font-bold text-[#B5090B]">
                  {name ? name.charAt(0).toUpperCase() : "C"}
                </div>
              )}

              <div className="flex-1">
                <input
                  id="edit-client-logo"
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  disabled={submitting}
                  onChange={(event) =>
                    handleLogoChange(event.target.files?.[0] ?? null)
                  }
                  className="w-full text-xs text-[#292929] file:mr-3 file:rounded-lg file:border-0 file:bg-[#FBF2F2] file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-[#B5090B] hover:file:bg-[#FBF2F2]/80"
                />
                <p className="mt-1 text-2xs text-[#77716A]">
                  Leave unchanged to keep current logo. PNG, JPG or WebP (max 2 MB).
                </p>
              </div>
            </div>
          </div>

          {error && (
            <p className="rounded-lg border border-[#B5090B]/30 bg-[#B5090B]/10 p-3 text-sm text-[#B5090B]">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-3 border-t border-[#E7E2DA] pt-4">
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
              disabled={submitting}
              className="rounded-lg bg-[#B5090B] px-5 py-2 text-sm font-semibold text-white shadow-xs hover:bg-[#960709] disabled:opacity-60 transition cursor-pointer"
            >
              {submitting ? "Saving..." : "Save Changes"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
