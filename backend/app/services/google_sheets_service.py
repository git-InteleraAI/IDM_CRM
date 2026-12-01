import re
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from typing import Any

from google.oauth2 import service_account
from googleapiclient.discovery import build
from googleapiclient.errors import HttpError

from app.core.config import settings


GOOGLE_SHEETS_SCOPES = [
    "https://www.googleapis.com/auth/spreadsheets.readonly"
]

REQUIRED_CANONICAL_FIELDS: dict[str, tuple[str, ...]] = {
    "id": (
        "id",
        "lead_id",
        "source_lead_id",
        "meta_lead_id",
        "fb_lead_id",
        "external_id",
    ),
    "full_name": (
        "full_name",
        "name",
        "lead_name",
        "customer_name",
        "client_name",
        "contact_name",
    ),
    "phone_number": (
        "phone_number",
        "phone",
        "phone_no",
        "contact_number",
        "contact_no",
        "mobile_number",
        "mobile_no",
        "mobile",
        "whatsapp_number",
        "telephone",
    ),
    "email": (
        "email",
        "email_address",
        "email_id",
        "e_mail",
        "lead_email",
        "work_email",
    ),
    "created_time": (
        "created_time",
        "created_at",
        "date_created",
        "created_date",
        "submitted_at",
        "submission_time",
        "lead_date",
        "created_on",
        "timestamp",
    ),
}


OPTIONAL_KNOWN_FIELDS: frozenset[str] = frozenset({
    "ad_id",
    "ad_name",
    "adset_id",
    "adset_name",
    "campaign_id",
    "campaign_name",
    "meta_campaign_id",
    "meta_campaign_name",
    "form_id",
    "form_name",
    "is_organic",
    "platform",
    "lead_status",
    "source_status",
    "priority",
    "area",
    "city",
    "location",
    "region",
})


def normalize_header(header: Any) -> str:
    """Normalize a spreadsheet column header into a canonical snake_case string."""
    if header is None:
        return ""
    return re.sub(r"[^a-z0-9]+", "_", str(header).strip().lower()).strip("_")


def find_missing_required_headers(headers: list[Any]) -> list[str]:
    """Return sorted list of canonical required fields not satisfied by headers."""
    normalized_set = {normalize_header(h) for h in headers if normalize_header(h)}
    return sorted(
        field
        for field, aliases in REQUIRED_CANONICAL_FIELDS.items()
        if not any(alias in normalized_set for alias in aliases)
    )


def _score_header_candidate(
    candidate_headers: list[str],
    row_index: int,
) -> tuple[int, int, float, int, int] | None:
    """
    Score a candidate row as a potential table header row.
    Returns None if the row is empty or clearly not a header row.
    Higher tuple values indicate stronger header candidates.
    """
    norm_cells = [
        (col_idx, normalize_header(cell))
        for col_idx, cell in enumerate(candidate_headers)
        if cell
    ]
    if not norm_cells:
        return None

    norm_values = {norm for _, norm in norm_cells if norm}
    required_matched = sum(
        1
        for aliases in REQUIRED_CANONICAL_FIELDS.values()
        if any(alias in norm_values for alias in aliases)
    )
    optional_matched = sum(1 for norm in norm_values if norm in OPTIONAL_KNOWN_FIELDS)
    total_recognized = required_matched + optional_matched

    if total_recognized == 0:
        return None

    # Reject false header candidates where header-like labels appear in far-right
    # columns after multiple non-header data cells (e.g. shifted/diagonal labels).
    recognized_cols = [
        col_idx
        for col_idx, norm in norm_cells
        if norm in OPTIONAL_KNOWN_FIELDS
        or any(norm in aliases for aliases in REQUIRED_CANONICAL_FIELDS.values())
    ]
    first_recognized_col = min(recognized_cols) if recognized_cols else len(candidate_headers)
    first_non_empty_col = norm_cells[0][0]
    density = total_recognized / len(norm_cells)

    if first_recognized_col - first_non_empty_col > 3:
        return None

    if required_matched < len(REQUIRED_CANONICAL_FIELDS) and density < 0.25 and first_recognized_col > 3:
        return None

    return (
        required_matched,
        round(density, 4),
        optional_matched,
        -first_recognized_col,
        -row_index,
    )


def detect_header_row(
    rows: list[list[Any]],
    max_scan_rows: int = 50,
) -> tuple[int, list[str], list[str]]:
    """
    Scan the top rows of a worksheet to locate the actual header row.
    Handles spreadsheets that begin with title banners, notes, blank rows,
    or data rows appearing above the header row, while rejecting false
    header-like labels scattered in far-right columns.

    Returns:
        (header_row_index, cleaned_headers, missing_required_fields)
    """
    if not rows:
        return 0, [], sorted(REQUIRED_CANONICAL_FIELDS.keys())

    scan_limit = min(len(rows), max_scan_rows)
    best_idx = 0
    best_headers = [str(h).strip() for h in rows[0]]
    best_missing = find_missing_required_headers(best_headers)
    best_score = _score_header_candidate(best_headers, 0) or (-1, 0.0, 0, 0, 0)

    # Fast path: row 0 already contains all required canonical fields with high density.
    if len(best_missing) == 0 and best_score[0] == len(REQUIRED_CANONICAL_FIELDS) and best_score[1] >= 0.5:
        return best_idx, best_headers, best_missing

    for idx in range(1, scan_limit):
        candidate_headers = [str(h).strip() for h in rows[idx]]
        score = _score_header_candidate(candidate_headers, idx)
        if score is None:
            continue

        if score > best_score:
            best_idx = idx
            best_headers = candidate_headers
            best_missing = find_missing_required_headers(candidate_headers)
            best_score = score

    return best_idx, best_headers, best_missing


class GoogleSheetsError(Exception):
    """Raised when Google Sheets access or retrieval fails."""


class GoogleSheetsService:

    def __init__(self):
        credentials_path = Path(settings.GOOGLE_SERVICE_ACCOUNT_FILE)

        if not credentials_path.is_file():
            raise GoogleSheetsError(
                "Google service-account JSON file was not found."
            )

        try:
            credentials = service_account.Credentials.from_service_account_file(
                str(credentials_path),
                scopes=GOOGLE_SHEETS_SCOPES,
            )

            self.service_account_email = credentials.service_account_email

            self.client = build(
                "sheets",
                "v4",
                credentials=credentials,
                cache_discovery=False,
            )

        except Exception as exc:
            raise GoogleSheetsError(
                f"Google authentication failed: {exc}"
            ) from exc

    @staticmethod
    def extract_spreadsheet_details(sheet_url: str) -> dict:
        try:
            parsed_url = urlparse(sheet_url.strip())

            if parsed_url.scheme != "https":
                raise ValueError("Only HTTPS Google Sheets URLs are allowed.")

            if parsed_url.hostname not in {
                "docs.google.com",
                "www.docs.google.com",
            }:
                raise ValueError("This is not a valid Google Sheets URL.")

            match = re.search(
                r"/spreadsheets/d/([a-zA-Z0-9_-]+)",
                parsed_url.path,
            )

            if not match:
                raise ValueError("Spreadsheet ID could not be extracted.")

            query = parse_qs(parsed_url.query)
            fragment_params = parse_qs(parsed_url.fragment)
            gid = query.get("gid", [None])[0] or fragment_params.get("gid", [None])[0]

            return {
                "spreadsheet_id": match.group(1),
                "worksheet_gid": gid,
            }

        except ValueError:
            raise
        except Exception as exc:
            raise ValueError("Invalid Google Sheets URL.") from exc

    def get_spreadsheet_metadata(self, spreadsheet_id: str) -> dict:
        try:
            response = (
                self.client.spreadsheets()
                .get(
                    spreadsheetId=spreadsheet_id,
                    fields="spreadsheetId,properties(title),sheets(properties(sheetId,title,index,gridProperties(rowCount,columnCount)))",
                )
                .execute()
            )

            return response

        except HttpError as exc:
            status = exc.resp.status

            if status == 403:
                raise GoogleSheetsError(
                    "Access denied. Share this spreadsheet with the "
                    "Google service-account email as Viewer."
                ) from exc

            if status == 404:
                raise GoogleSheetsError(
                    "Spreadsheet not found. Check the spreadsheet URL."
                ) from exc

            raise GoogleSheetsError(
                f"Google Sheets API returned HTTP {status}."
            ) from exc

    def get_worksheet_data(
        self,
        spreadsheet_id: str,
        worksheet_name: str,
    ) -> list:
        try:
            response = (
                self.client.spreadsheets()
                .values()
                .get(
                    spreadsheetId=spreadsheet_id,
                    range=f"'{worksheet_name.replace(chr(39), chr(39) + chr(39))}'!A:ZZ",
                )
                .execute()
            )

            return response.get("values", [])

        except HttpError as exc:
            raise GoogleSheetsError(
                f"Could not read worksheet: {exc}"
            ) from exc

    def test_connection(self, sheet_url: str) -> dict:
        details = self.extract_spreadsheet_details(sheet_url)

        metadata = self.get_spreadsheet_metadata(
            details["spreadsheet_id"]
        )

        worksheets = [
            {
                "title": sheet["properties"]["title"],
                "gid": str(sheet["properties"]["sheetId"]),
                "index": sheet["properties"]["index"],
            }
            for sheet in metadata.get("sheets", [])
        ]

        selected_gid = details["worksheet_gid"]

        selected_worksheet = None

        if selected_gid is not None:
            selected_worksheet = next(
                (
                    sheet
                    for sheet in worksheets
                    if sheet["gid"] == selected_gid
                ),
                None,
            )

            if selected_worksheet is None:
                raise GoogleSheetsError(
                    f"Worksheet gid {selected_gid} was not found."
                )

        elif worksheets:
            selected_worksheet = worksheets[0]

        if selected_worksheet is None:
            raise GoogleSheetsError(
                "No worksheets were found in this spreadsheet."
            )

        rows = self.get_worksheet_data(
            details["spreadsheet_id"],
            selected_worksheet["title"],
        )

        header_row_idx, headers, missing_headers = detect_header_row(rows)

        sample_data_rows = [
            row
            for idx, row in enumerate(rows)
            if idx != header_row_idx and any(str(cell).strip() for cell in row)
        ]

        return {
            "success": True,
            "spreadsheet_title": metadata["properties"]["title"],
            "spreadsheet_id": details["spreadsheet_id"],
            "service_account_email": self.service_account_email,
            "worksheets": worksheets,
            "selected_worksheet": selected_worksheet["title"],
            "selected_gid": selected_worksheet["gid"],
            "total_rows_including_header": len(sample_data_rows) + (1 if rows else 0),
            "header_row_number": header_row_idx + 1 if rows else None,
            "headers": headers,
            "sample_rows": sample_data_rows[:3],
            "valid_headers": len(missing_headers) == 0,
            "missing_headers": missing_headers,
        }