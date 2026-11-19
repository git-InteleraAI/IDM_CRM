import { createPortal } from "react-dom";
import { useEffect, useState, type FormEvent } from "react";
import {
  clientService,
  validateCreateClientInput,
  type Client,
} from "../services/client.service";

interface AddClientModalProps {
  onClose: () => void;
  onClientCreated: (client: Client) => void;
}

interface CreatedCredentials {
  email: string;
  password: string;
}

export default function AddClientModal({
  onClose,
  onClientCreated,
}: AddClientModalProps) {
  const [name, setName] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [joiningDate, setJoiningDate] = useState("");
  const [location, setLocation] = useState("");
  const [reelsCommitment, setReelsCommitment] = useState("0");
  const [postsCommitment, setPostsCommitment] = useState("0");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [contactNumber, setContactNumber] = useState("");
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [credentials, setCredentials] =
    useState<CreatedCredentials | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const handleLogoChange = (file: File | null) => {
    setError(null);

    if (!file) {
      setLogoFile(null);
      setPreviewUrl(null);
      return;
    }

    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      setError("Only PNG, JPG, JPEG and WebP images are allowed.");
      return;
    }

    if (file.size > 2 * 1024 * 1024) {
      setError("Logo file size must not exceed 2 MB.");
      return;
    }

    setLogoFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    const validation = validateCreateClientInput({
      name,
      businessName,
      location,
      contactNumber,
      email,
      password,
      joiningDate,
      reelsCommitment,
      postsCommitment,
      hasLogo: Boolean(logoFile),
    });

    if (!validation.isValid) {
      setError(validation.error);
      return;
    }

    if (!logoFile) {
      setError("Please select a client logo.");
      return;
    }

    const reels = Number(reelsCommitment);
    const posts = Number(postsCommitment);

    try {
      setSubmitting(true);

      const result = await clientService.createClientAccount({
        name: name.trim(),
        business_name: businessName.trim(),
        joining_date: joiningDate,
        location: location.trim(),
        monthly_reels_commitment: reels,
        monthly_posts_commitment: posts,
        email: email.trim().toLowerCase(),
        password,
        contact_number: contactNumber.trim(),
        logo_file: logoFile,
      });

      onClientCreated(result.client);

      // Keep the password only in this temporary success-screen state.
      setCredentials({
        email: result.login.email,
        password,
      });

      setPassword("");
    } catch (err) {
      console.error("Failed to create client account:", err);

      setError(
        err instanceof Error
          ? err.message
          : "Unable to create client. Please try again."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyCredentials = async () => {
    if (!credentials) return;

    const textToCopy =
      `Client Login Credentials\n` +
      `Email: ${credentials.email}\n` +
      `Temporary Password: ${credentials.password}`;

    try {
      await navigator.clipboard.writeText(textToCopy);
      setCopied(true);
    } catch {
      setError(
        "Unable to copy automatically. Please select and copy the credentials manually."
      );
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#292929]/50 backdrop-blur-xs p-4"
      onClick={(event) => event.stopPropagation()}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !submitting) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-client-title"
        className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-[#FFFFFF] shadow-xl border border-[#E7E2DA]"
      >
        {credentials ? (
          <>
            <div className="border-b border-[#E7E2DA] px-6 py-5">
              <div className="flex items-center gap-3">
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#16845B]/10 text-2xl text-[#16845B]">
                  ✓
                </div>
                <div>
                  <h2 className="text-xl font-semibold text-[#292929]">
                    Client Created Successfully!
                  </h2>
                  <p className="mt-1 text-sm text-[#77716A]">
                    The client account and login credentials are ready.
                  </p>
                </div>
              </div>
            </div>

            <div className="space-y-5 overflow-y-auto p-6">
              <div className="rounded-xl border border-[#16845B]/30 bg-[#16845B]/10 p-4">
                <p className="text-sm font-semibold text-[#16845B]">
                  Account created successfully
                </p>
                <p className="mt-1 text-sm text-[#16845B]">
                  Copy these credentials and share them privately with the
                  client.
                </p>
              </div>

              <div>
                <label className="mb-2 block text-sm font-medium text-[#292929]">
                  Login Email
                </label>
                <div className="rounded-lg border border-[#E7E2DA] bg-[#F3EFE8] px-4 py-3 text-sm text-[#292929]">
                  {credentials.email}
                </div>
              </div>

              <div>
                <label className="mb-2 block text-sm font-medium text-[#292929]">
                  Temporary Password
                </label>
                <div className="rounded-lg border border-[#E7E2DA] bg-[#F3EFE8] px-4 py-3 font-mono text-sm text-[#292929]">
                  {credentials.password}
                </div>
              </div>

              <button
                type="button"
                onClick={handleCopyCredentials}
                className="w-full rounded-lg bg-[#B5090B] px-5 py-3 text-sm font-semibold text-white shadow-xs transition hover:bg-[#960709] cursor-pointer"
              >
                {copied ? "✓ Credentials Copied" : "Copy Credentials"}
              </button>

              <p className="text-xs text-[#77716A]">
                Important: This password is shown only on this screen. Store
                or share it securely before closing this window. The client
                should change it after their first login.
              </p>

              {error && (
                <div className="rounded-lg border border-[#B5090B]/30 bg-[#B5090B]/10 p-3 text-sm text-[#B5090B]">
                  {error}
                </div>
              )}
            </div>

            <div className="flex justify-end border-t border-[#E7E2DA] px-6 py-4">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg bg-[#292929] px-6 py-2.5 text-sm font-semibold text-white hover:bg-black transition cursor-pointer"
              >
                Done
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="flex items-center justify-between border-b border-[#E7E2DA] px-6 py-5">
              <div>
                <h2
                  id="add-client-title"
                  className="text-xl font-semibold text-[#292929]"
                >
                  Add New Client
                </h2>
                <p className="mt-1 text-sm text-[#77716A]">
                  Enter company details and create its client portal login.
                </p>
              </div>

              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                aria-label="Close dialog"
                className="text-2xl text-[#77716A] hover:text-[#292929] disabled:opacity-50 transition cursor-pointer"
              >
                &times;
              </button>
            </div>

            <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
              <div className="space-y-6 overflow-y-auto p-6">
                <div>
                  <h3 className="mb-4 text-xs font-semibold uppercase tracking-wider text-[#B5090B]">
                    Company Information
                  </h3>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-2 block text-sm font-medium text-[#292929]">
                        Client Name *
                      </label>
                      <input
                        type="text"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Enter client name"
                        maxLength={150}
                        required
                        disabled={submitting}
                        className="w-full rounded-lg border border-[#E7E2DA] bg-white px-4 py-2.5 text-sm text-[#292929] outline-none transition focus:border-[#B5090B] focus:ring-1 focus:ring-[#B5090B] placeholder:text-[#77716A] disabled:bg-[#F3EFE8]"
                      />
                    </div>

                    <div>
                      <label className="mb-2 block text-sm font-medium text-[#292929]">
                        Business Name *
                      </label>
                      <input
                        type="text"
                        value={businessName}
                        onChange={(e) => setBusinessName(e.target.value)}
                        placeholder="Enter business name"
                        maxLength={200}
                        required
                        disabled={submitting}
                        className="w-full rounded-lg border border-[#E7E2DA] bg-white px-4 py-2.5 text-sm text-[#292929] outline-none transition focus:border-[#B5090B] focus:ring-1 focus:ring-[#B5090B] placeholder:text-[#77716A] disabled:bg-[#F3EFE8]"
                      />
                    </div>

                    <div>
                      <label className="mb-2 block text-sm font-medium text-[#292929]">
                        Joining Date *
                      </label>
                      <input
                        type="date"
                        value={joiningDate}
                        onChange={(e) => setJoiningDate(e.target.value)}
                        required
                        disabled={submitting}
                        className="w-full rounded-lg border border-[#E7E2DA] bg-white px-4 py-2.5 text-sm text-[#292929] outline-none transition focus:border-[#B5090B] focus:ring-1 focus:ring-[#B5090B] disabled:bg-[#F3EFE8]"
                      />
                    </div>

                    <div>
                      <label className="mb-2 block text-sm font-medium text-[#292929]">
                        Location *
                      </label>
                      <input
                        type="text"
                        value={location}
                        onChange={(e) => setLocation(e.target.value)}
                        placeholder="City / Area"
                        maxLength={500}
                        required
                        disabled={submitting}
                        className="w-full rounded-lg border border-[#E7E2DA] bg-white px-4 py-2.5 text-sm text-[#292929] outline-none transition focus:border-[#B5090B] focus:ring-1 focus:ring-[#B5090B] placeholder:text-[#77716A] disabled:bg-[#F3EFE8]"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="mb-2 block text-sm font-medium text-[#292929]">
                        Contact Number *
                      </label>
                      <input
                        type="tel"
                        value={contactNumber}
                        onChange={(e) => setContactNumber(e.target.value)}
                        placeholder="Enter contact number"
                        maxLength={30}
                        required
                        disabled={submitting}
                        className="w-full rounded-lg border border-[#E7E2DA] bg-white px-4 py-2.5 text-sm text-[#292929] outline-none transition focus:border-[#B5090B] focus:ring-1 focus:ring-[#B5090B] placeholder:text-[#77716A] disabled:bg-[#F3EFE8]"
                      />
                    </div>
                  </div>
                </div>

                <div className="border-t border-[#E7E2DA] pt-5">
                  <h3 className="mb-4 text-xs font-semibold uppercase tracking-wider text-[#B5090B]">
                    Monthly Commitment
                  </h3>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-2 block text-sm font-medium text-[#292929]">
                        Reels per Month *
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="1"
                        value={reelsCommitment}
                        onChange={(e) => setReelsCommitment(e.target.value)}
                        required
                        disabled={submitting}
                        className="w-full rounded-lg border border-[#E7E2DA] bg-white px-4 py-2.5 text-sm text-[#292929] outline-none transition focus:border-[#B5090B] focus:ring-1 focus:ring-[#B5090B] disabled:bg-[#F3EFE8]"
                      />
                    </div>

                    <div>
                      <label className="mb-2 block text-sm font-medium text-[#292929]">
                        Posts per Month *
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="1"
                        value={postsCommitment}
                        onChange={(e) => setPostsCommitment(e.target.value)}
                        required
                        disabled={submitting}
                        className="w-full rounded-lg border border-[#E7E2DA] bg-white px-4 py-2.5 text-sm text-[#292929] outline-none transition focus:border-[#B5090B] focus:ring-1 focus:ring-[#B5090B] disabled:bg-[#F3EFE8]"
                      />
                    </div>
                  </div>
                </div>

                <div className="border-t border-[#E7E2DA] pt-5">
                  <h3 className="mb-4 text-xs font-semibold uppercase tracking-wider text-[#B5090B]">
                    Client Portal Login
                  </h3>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="sm:col-span-2">
                      <label className="mb-2 block text-sm font-medium text-[#292929]">
                        Login Email *
                      </label>
                      <input
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="client@example.com"
                        maxLength={254}
                        required
                        autoComplete="off"
                        disabled={submitting}
                        className="w-full rounded-lg border border-[#E7E2DA] bg-white px-4 py-2.5 text-sm text-[#292929] outline-none transition focus:border-[#B5090B] focus:ring-1 focus:ring-[#B5090B] placeholder:text-[#77716A] disabled:bg-[#F3EFE8]"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="mb-2 block text-sm font-medium text-[#292929]">
                        Temporary Password *
                      </label>
                      <input
                        type="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Minimum 8 characters"
                        minLength={8}
                        maxLength={128}
                        required
                        autoComplete="new-password"
                        disabled={submitting}
                        className="w-full rounded-lg border border-[#E7E2DA] bg-white px-4 py-2.5 text-sm text-[#292929] outline-none transition focus:border-[#B5090B] focus:ring-1 focus:ring-[#B5090B] placeholder:text-[#77716A] disabled:bg-[#F3EFE8]"
                      />
                      <p className="mt-1 text-xs text-[#77716A]">
                        This password will be shown once after account creation.
                      </p>
                    </div>
                  </div>
                </div>

                <div className="border-t border-[#E7E2DA] pt-5">
                  <h3 className="mb-4 text-xs font-semibold uppercase tracking-wider text-[#B5090B]">
                    Client Branding
                  </h3>

                  <label className="mb-2 block text-sm font-medium text-[#292929]">
                    Client Logo * (PNG, JPG or WebP; max 2 MB)
                  </label>

                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) =>
                      handleLogoChange(e.currentTarget.files?.[0] ?? null)
                    }
                    required={!logoFile}
                    disabled={submitting}
                    className="w-full rounded-lg border border-[#E7E2DA] px-4 py-2 text-sm text-[#292929] file:mr-4 file:rounded-md file:border-0 file:bg-[#FBF2F2] file:px-3 file:py-1.5 file:font-semibold file:text-[#B5090B] hover:file:bg-[#FBF2F2]/80 disabled:bg-[#F3EFE8]"
                  />

                  {previewUrl && (
                    <div className="mt-4 flex items-center gap-4 rounded-lg border border-[#E7E2DA] p-3 bg-[#F3EFE8]">
                      <img
                        src={previewUrl}
                        alt="Client logo preview"
                        className="h-16 w-16 rounded-lg border border-[#E7E2DA] object-contain bg-white"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[#292929]">
                          Logo preview
                        </p>
                        <p className="truncate text-xs text-[#77716A]">
                          {logoFile?.name}
                        </p>
                      </div>
                    </div>
                  )}
                </div>

                <div className="rounded-lg bg-[#F3EFE8] border border-[#E7E2DA] p-3 text-sm text-[#77716A]">
                  New clients will be created with Active status. Login
                  credentials must be shared privately with the client.
                </div>

                {error && (
                  <div className="rounded-lg border border-[#B5090B]/30 bg-[#B5090B]/10 p-3 text-sm text-[#B5090B]">
                    {error}
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-3 border-t border-[#E7E2DA] px-6 py-4">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={submitting}
                  className="rounded-lg border border-[#E7E2DA] bg-white px-4 py-2 text-sm font-medium text-[#292929] hover:bg-[#F3EFE8] disabled:opacity-50 transition cursor-pointer"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-lg bg-[#B5090B] px-5 py-2 text-sm font-medium text-white shadow-xs hover:bg-[#960709] disabled:cursor-not-allowed disabled:opacity-50 transition cursor-pointer"
                >
                  {submitting ? "Creating Client..." : "Create Client"}
                </button>
              </div>
            </form>
          </>
        )}
      </div>
    </div>,
    document.body
  );
}
