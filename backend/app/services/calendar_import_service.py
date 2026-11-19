import io
import re
from datetime import date, datetime, time
from typing import Any, Dict, List, Optional, Set, Tuple

import openpyxl


VALID_EVENT_TYPES = {
    "shoot",
    "editing",
    "video_uploaded",
    "campaign_launch",
    "holiday",
    "other",
}

EVENT_TYPE_MAPPINGS = {
    "shoot": "shoot",
    "shooting": "shoot",
    "ad shoot": "shoot",
    "video shoot": "shoot",
    "photo shoot": "shoot",
    "photoshoot": "shoot",
    "filming": "shoot",
    "production": "shoot",
    "recording": "shoot",
    "editing": "editing",
    "edit": "editing",
    "video edit": "editing",
    "reel edit": "editing",
    "video editing": "editing",
    "post production": "editing",
    "color grading": "editing",
    "video_uploaded": "video_uploaded",
    "uploaded": "video_uploaded",
    "upload": "video_uploaded",
    "video upload": "video_uploaded",
    "post": "video_uploaded",
    "posting": "video_uploaded",
    "publish": "video_uploaded",
    "published": "video_uploaded",
    "reel publish": "video_uploaded",
    "campaign_launch": "campaign_launch",
    "campaign launch": "campaign_launch",
    "launch": "campaign_launch",
    "ads live": "campaign_launch",
    "ads active": "campaign_launch",
    "holiday": "holiday",
    "leave": "holiday",
    "off": "holiday",
    "festival": "holiday",
    "vacation": "holiday",
    "closed": "holiday",
}

WEEKDAY_NAMES = {
    "monday",
    "tuesday",
    "wednesday",
    "thursday",
    "friday",
    "saturday",
    "sunday",
    "mon",
    "tue",
    "wed",
    "thu",
    "fri",
    "sat",
    "sun",
}

MONTH_NAME_MAP = {
    "january": 1,
    "jan": 1,
    "february": 2,
    "feb": 2,
    "march": 3,
    "mar": 3,
    "april": 4,
    "apr": 4,
    "may": 5,
    "june": 6,
    "jun": 6,
    "july": 7,
    "jul": 7,
    "august": 8,
    "aug": 8,
    "september": 9,
    "sep": 9,
    "sept": 9,
    "october": 10,
    "oct": 10,
    "november": 11,
    "nov": 11,
    "december": 12,
    "dec": 12,
}

DECORATIVE_STRINGS = {
    "week",
    "notes",
    "status",
    "owner",
    "remarks",
    "calendar",
    "schedule",
    "marketing",
    "events",
    "details",
    "description",
    "time",
    "activity",
    "activities",
    "date",
    "day",
}

HEADER_ALIASES = {
    "event_date": [
        "date",
        "event date",
        "event_date",
        "day",
        "schedule date",
        "scheduled date",
        "shoot date",
        "posting date",
        "timeline",
    ],
    "title": [
        "title",
        "event title",
        "event_title",
        "event",
        "activity",
        "topic",
        "name",
        "headline",
        "concept",
        "content topic",
        "content title",
        "task",
    ],
    "event_type": [
        "type",
        "event type",
        "event_type",
        "category",
        "kind",
        "event category",
        "deliverable",
    ],
    "description": [
        "description",
        "desc",
        "details",
        "notes",
        "note",
        "remarks",
        "caption",
        "concept details",
    ],
    "start_time": [
        "start time",
        "start_time",
        "start",
        "from",
        "time from",
    ],
    "end_time": [
        "end time",
        "end_time",
        "end",
        "to",
        "time to",
    ],
}


def _normalize_header(value: Any) -> str:
    if value is None:
        return ""
    text = str(value).strip().lower()
    text = re.sub(r"[\s_]+", " ", text)
    return text.strip()


def _normalize_event_type(raw_type: Any) -> str:
    if not raw_type:
        return "other"
    cleaned = str(raw_type).strip().lower()
    cleaned = re.sub(r"[_\-]+", " ", cleaned)
    if cleaned in VALID_EVENT_TYPES:
        return cleaned
    for alias, target in EVENT_TYPE_MAPPINGS.items():
        if alias in cleaned:
            return target
    return "other"


def _is_decorative_or_label(text: str) -> bool:
    cleaned = text.strip().lower()
    if not cleaned:
        return True
    if cleaned in WEEKDAY_NAMES:
        return True
    if cleaned in DECORATIVE_STRINGS:
        return True
    if re.fullmatch(r"^(week\s*\d+|day\s*\d+)$", cleaned):
        return True
    if re.fullmatch(r"^[\W_\-]+$", cleaned):
        return True
    return False


def _extract_month_year(text: str) -> Tuple[Optional[int], Optional[int]]:
    cleaned = text.lower()
    found_year = None
    y_match = re.search(r"\b(202\d|203\d)\b", cleaned)
    if y_match:
        found_year = int(y_match.group(1))

    found_month = None
    for name, num in MONTH_NAME_MAP.items():
        if re.search(rf"\b{name}\b", cleaned):
            found_month = num
            break

    return found_month, found_year


def _parse_flexible_date(
    val: Any,
    default_year: Optional[int] = None,
    default_month: Optional[int] = None,
) -> Tuple[Optional[date], bool, List[str]]:
    """
    Parses a date value, returning:
        (resolved_date, is_ambiguous, ambiguity_options)
    """
    if val is None:
        return None, False, []

    # 1. Native Python date/datetime from Excel
    if isinstance(val, datetime):
        return val.date(), False, []
    if isinstance(val, date):
        return val, False, []

    # 2. Number that might be an integer day number
    if isinstance(val, (int, float)) and 1 <= val <= 31:
        day_int = int(val)
        if default_year and default_month:
            try:
                resolved = date(default_year, default_month, day_int)
                return resolved, False, []
            except ValueError:
                return None, False, []

    text = str(val).strip()
    if not text or _is_decorative_or_label(text):
        return None, False, []

    # 3. Check ISO YYYY-MM-DD
    iso_match = re.fullmatch(r"(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})", text)
    if iso_match:
        try:
            y, m, d = int(iso_match.group(1)), int(iso_match.group(2)), int(iso_match.group(3))
            return date(y, m, d), False, []
        except ValueError:
            return None, False, []

    # 4. Check Date strings with named month: e.g. "20 Nov 2026", "November 20, 2026", "20-Nov-26"
    for fmt in (
        "%d %b %Y",
        "%d %B %Y",
        "%b %d, %Y",
        "%B %d, %Y",
        "%d-%b-%Y",
        "%d-%b-%y",
        "%d-%B-%Y",
        "%b %d %Y",
    ):
        try:
            dt = datetime.strptime(text, fmt)
            return dt.date(), False, []
        except ValueError:
            pass

    # 5. Check numeric 2-part or 3-part: DD/MM/YYYY vs MM/DD/YYYY
    num_match = re.fullmatch(r"(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})", text)
    if num_match:
        part1, part2, y_part = int(num_match.group(1)), int(num_match.group(2)), int(num_match.group(3))
        if y_part < 100:
            y_part += 2000

        # Case A: both parts <= 12 -> Ambiguous! (e.g. 03/04/2026 could be March 4 or April 3)
        if 1 <= part1 <= 12 and 1 <= part2 <= 12:
            if part1 == part2:
                # Same day and month e.g. 05/05/2026
                try:
                    return date(y_part, part1, part2), False, []
                except ValueError:
                    return None, False, []

            # Generate both options
            opt_dd_mm = f"{y_part:04d}-{part2:02d}-{part1:02d}"  # DD/MM/YYYY
            opt_mm_dd = f"{y_part:04d}-{part1:02d}-{part2:02d}"  # MM/DD/YYYY
            # Standard assumption in IDM Portal is DD/MM/YYYY
            try:
                primary = date(y_part, part2, part1)
                return primary, True, [opt_dd_mm, opt_mm_dd]
            except ValueError:
                return None, False, []

        # Case B: part1 > 12 -> must be DD/MM/YYYY
        if part1 > 12 and 1 <= part2 <= 12:
            try:
                return date(y_part, part2, part1), False, []
            except ValueError:
                return None, False, []

        # Case C: part2 > 12 -> must be MM/DD/YYYY
        if part2 > 12 and 1 <= part1 <= 12:
            try:
                return date(y_part, part1, part2), False, []
            except ValueError:
                return None, False, []

    # 6. Check single day number as string e.g. "15" or "15th"
    day_match = re.fullmatch(r"(\d{1,2})(?:st|nd|rd|th)?", text)
    if day_match and default_year and default_month:
        try:
            d_val = int(day_match.group(1))
            return date(default_year, default_month, d_val), False, []
        except ValueError:
            pass

    return None, False, []


def _parse_excel_time(val: Any) -> Optional[str]:
    if val is None:
        return None
    if isinstance(val, time):
        return val.strftime("%H:%M:%S")
    if isinstance(val, datetime):
        return val.time().strftime("%H:%M:%S")

    text = str(val).strip()
    if not text:
        return None

    for fmt in ("%H:%M:%S", "%H:%M", "%I:%M %p", "%I:%M%p"):
        try:
            t = datetime.strptime(text, fmt).time()
            return t.strftime("%H:%M:%S")
        except ValueError:
            continue
    return None


class CalendarImportEngine:
    """
    Intelligent layered Excel calendar parsing engine.
    Supports:
      - Layout A: Flat Table (Vertical tabular schedule)
      - Layout B: Horizontal Calendar Matrix (Dates across columns)
      - Layout C: Vertical Calendar Matrix (Dates down rows, categories across columns)
      - Layout D: Monthly Calendar Grid (Classic 7-day box grid)
    """

    @classmethod
    def analyze_workbook(cls, file_bytes: bytes) -> Dict[str, Any]:
        try:
            wb = openpyxl.load_workbook(io.BytesIO(file_bytes), data_only=True)
        except Exception as exc:
            raise ValueError(f"Invalid or corrupted Excel workbook: {exc}") from exc

        sheets_detected = wb.sheetnames
        if not sheets_detected:
            raise ValueError("The workbook contains no worksheets.")

        layouts_detected: Dict[str, str] = {}
        all_detected_events: List[Dict[str, Any]] = []
        all_errors: List[Dict[str, Any]] = []

        total_dates_count = 0
        total_activities_count = 0

        for sheet_name in sheets_detected:
            sheet = wb[sheet_name]
            if not sheet or sheet.max_row is None or sheet.max_row < 1:
                continue

            # Layer 1: Extract sheet merged ranges map
            merged_map = cls._build_merged_map(sheet)

            # Detect sheet context (month, year)
            sheet_month, sheet_year = _extract_month_year(sheet_name)
            if not sheet_year or not sheet_month:
                # Scan top rows for month/year title
                for r in range(1, min(6, sheet.max_row + 1)):
                    for c in range(1, min(10, sheet.max_column + 1)):
                        val = str(sheet.cell(row=r, column=c).value or "")
                        m, y = _extract_month_year(val)
                        if m and not sheet_month:
                            sheet_month = m
                        if y and not sheet_year:
                            sheet_year = y

            # Fallback to current year if only month found
            if sheet_month and not sheet_year:
                sheet_year = date.today().year

            # Layer 2: Detect layout and extract
            events, errors, layout_type = cls._extract_sheet_events(
                sheet,
                sheet_name,
                merged_map,
                sheet_month,
                sheet_year,
            )

            layouts_detected[sheet_name] = layout_type
            all_detected_events.extend(events)
            all_errors.extend(errors)

            # Count unique dates and activities
            total_dates_count += len({ev["event_date"] for ev in events})
            total_activities_count += len(events)

        if not all_detected_events and not all_errors:
            raise ValueError(
                "Unable to identify any calendar dates or activities in this workbook. "
                "Please verify that the spreadsheet contains dates and activity titles."
            )

        return {
            "sheets_detected": sheets_detected,
            "layouts_detected": layouts_detected,
            "total_dates_detected": total_dates_count,
            "total_activities_detected": total_activities_count,
            "detected_events": all_detected_events,
            "errors": all_errors,
        }

    @classmethod
    def _build_merged_map(cls, sheet) -> Dict[Tuple[int, int], Tuple[Any, int, int]]:
        merged_map: Dict[Tuple[int, int], Tuple[Any, int, int]] = {}
        for rng in sheet.merged_cells.ranges:
            top_val = sheet.cell(row=rng.min_row, column=rng.min_col).value
            for row in range(rng.min_row, rng.max_row + 1):
                for col in range(rng.min_col, rng.max_col + 1):
                    merged_map[(row, col)] = (top_val, rng.min_row, rng.min_col)
        return merged_map

    @classmethod
    def _get_cell_val(cls, sheet, row: int, col: int, merged_map: Dict[Tuple[int, int], Any]) -> Any:
        if (row, col) in merged_map:
            val_entry = merged_map[(row, col)]
            return val_entry[0] if isinstance(val_entry, tuple) else val_entry
        return sheet.cell(row=row, column=col).value

    @classmethod
    def _get_cell_origin(cls, sheet, row: int, col: int, merged_map: Dict[Tuple[int, int], Any]) -> Tuple[int, int]:
        if (row, col) in merged_map:
            val_entry = merged_map[(row, col)]
            if isinstance(val_entry, tuple) and len(val_entry) >= 3:
                return val_entry[1], val_entry[2]
        return row, col

    @classmethod
    def _extract_sheet_events(
        cls,
        sheet,
        sheet_name: str,
        merged_map: Dict[Tuple[int, int], Any],
        sheet_month: Optional[int],
        sheet_year: Optional[int],
    ) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]], str]:
        # Strategy 1: Check for Monthly Calendar Grid (Weekday headers e.g. Mon, Tue... or Sun...Sat)
        grid_events = cls._try_monthly_grid(sheet, sheet_name, merged_map, sheet_month, sheet_year)
        if grid_events:
            return grid_events, [], "Monthly Calendar Grid"

        # Strategy 2: Check for Tabular Table (header row with Date and Activity)
        tab_events, tab_errors = cls._try_tabular(sheet, sheet_name, merged_map, sheet_month, sheet_year)
        if tab_events:
            return tab_events, tab_errors, "Tabular Flat Table"

        # Strategy 3: Check for Horizontal Calendar Matrix (Dates across columns in row)
        h_events = cls._try_horizontal_matrix(sheet, sheet_name, merged_map, sheet_month, sheet_year)
        if h_events:
            return h_events, [], "Horizontal Calendar Matrix"

        # Strategy 4: Check for Vertical Calendar Matrix (Dates down column, categories across)
        v_events = cls._try_vertical_matrix(sheet, sheet_name, merged_map, sheet_month, sheet_year)
        if v_events:
            return v_events, [], "Vertical Calendar Matrix"

        return [], tab_errors, "Unknown / Unsupported Layout"

    @classmethod
    def _try_tabular(
        cls,
        sheet,
        sheet_name: str,
        merged_map: Dict[Tuple[int, int], Any],
        sheet_month: Optional[int],
        sheet_year: Optional[int],
    ) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
        """
        Parses vertical flat tables with flexible headers.
        """
        events: List[Dict[str, Any]] = []
        errors: List[Dict[str, Any]] = []

        header_row_idx = None
        col_map: Dict[str, int] = {}

        max_r = min(15, sheet.max_row)
        max_c = min(30, sheet.max_column)

        for r in range(1, max_r + 1):
            temp_map: Dict[str, int] = {}
            for c in range(1, max_c + 1):
                val = _normalize_header(cls._get_cell_val(sheet, r, c, merged_map))
                if not val:
                    continue
                for field, aliases in HEADER_ALIASES.items():
                    if field not in temp_map and val in aliases:
                        temp_map[field] = c

            if "event_date" in temp_map and "title" in temp_map:
                header_row_idx = r
                col_map = temp_map
                break

        if not header_row_idx:
            return [], []

        date_col = col_map["event_date"]
        title_col = col_map["title"]
        type_col = col_map.get("event_type")
        desc_col = col_map.get("description")
        start_col = col_map.get("start_time")
        end_col = col_map.get("end_time")

        for r in range(header_row_idx + 1, sheet.max_row + 1):
            raw_date = cls._get_cell_val(sheet, r, date_col, merged_map)
            raw_title = cls._get_cell_val(sheet, r, title_col, merged_map)

            if raw_date is None and raw_title is None:
                continue

            parsed_date, is_ambig, ambig_opts = _parse_flexible_date(
                raw_date, sheet_year, sheet_month
            )

            if not parsed_date:
                if raw_title and not _is_decorative_or_label(str(raw_title)):
                    errors.append({
                        "source_sheet": sheet_name,
                        "source_cell": sheet.cell(row=r, column=date_col).coordinate,
                        "field": "event_date",
                        "value": str(raw_date or ""),
                        "message": "Invalid or missing date for activity.",
                    })
                continue

            cleaned_title = str(raw_title).strip() if raw_title is not None else ""
            if 0 < len(cleaned_title) < 2:
                errors.append({
                    "source_sheet": sheet_name,
                    "source_cell": sheet.cell(row=r, column=title_col).coordinate,
                    "field": "title",
                    "value": cleaned_title,
                    "message": "Title must be at least 2 characters.",
                })
                continue

            if not cleaned_title or _is_decorative_or_label(cleaned_title):
                continue

            raw_type = cls._get_cell_val(sheet, r, type_col, merged_map) if type_col else None
            event_type = _normalize_event_type(raw_type)

            raw_desc = cls._get_cell_val(sheet, r, desc_col, merged_map) if desc_col else None
            description = str(raw_desc).strip() if raw_desc is not None else ""

            raw_start = cls._get_cell_val(sheet, r, start_col, merged_map) if start_col else None
            raw_end = cls._get_cell_val(sheet, r, end_col, merged_map) if end_col else None

            start_time = _parse_excel_time(raw_start)
            end_time = _parse_excel_time(raw_end)

            if start_time and end_time and end_time <= start_time:
                errors.append({
                    "source_sheet": sheet_name,
                    "source_cell": sheet.cell(row=r, column=end_col).coordinate if end_col else sheet.cell(row=r, column=title_col).coordinate,
                    "field": "end_time",
                    "value": f"{start_time} - {end_time}",
                    "message": "End time must be after start time.",
                })
                continue

            events.append({
                "source_sheet": sheet_name,
                "source_cell": sheet.cell(row=r, column=title_col).coordinate,
                "event_date": parsed_date.isoformat(),
                "title": cleaned_title,
                "event_type": event_type,
                "description": description or None,
                "start_time": start_time,
                "end_time": end_time,
                "confidence": "high" if not is_ambig else "medium",
                "is_ambiguous": is_ambig,
                "ambiguity_options": ambig_opts,
                "import_key": f"{parsed_date.isoformat()}:{cleaned_title.lower()}",
            })

        return events, errors

    @classmethod
    def _try_monthly_grid(
        cls,
        sheet,
        sheet_name: str,
        merged_map: Dict[Tuple[int, int], Any],
        sheet_month: Optional[int],
        sheet_year: Optional[int],
    ) -> List[Dict[str, Any]]:
        """
        Detects 7-column calendar grids where weekday names header is followed by day numbers & events.
        """
        events: List[Dict[str, Any]] = []

        weekday_row_idx = None
        col_indices: List[int] = []

        max_r = min(10, sheet.max_row)
        for r in range(1, max_r + 1):
            matches = []
            for c in range(1, sheet.max_column + 1):
                val = _normalize_header(cls._get_cell_val(sheet, r, c, merged_map))
                if val in WEEKDAY_NAMES:
                    matches.append(c)

            if len(matches) >= 5:  # At least 5 weekdays detected in this row
                weekday_row_idx = r
                col_indices = matches
                break

        if not weekday_row_idx:
            return []

        target_year = sheet_year or date.today().year
        target_month = sheet_month or date.today().month

        # Step through rows below weekday header
        # Usually arranged in blocks: Row R has day numbers, Row R+1 (or R+1..R+3) has activities
        r = weekday_row_idx + 1
        while r <= sheet.max_row:
            # Check if row r has day numbers (1..31)
            day_cells: Dict[int, int] = {}
            for col in col_indices:
                val = cls._get_cell_val(sheet, r, col, merged_map)
                if isinstance(val, (int, float)) and 1 <= val <= 31:
                    day_cells[col] = int(val)
                elif isinstance(val, str) and val.strip().isdigit() and 1 <= int(val.strip()) <= 31:
                    day_cells[col] = int(val.strip())

            if not day_cells:
                r += 1
                continue

            # Look for activity rows directly underneath day_cells row
            # Collect activities until the next day number row or 4 rows down
            next_row = r + 1
            while next_row <= sheet.max_row:
                # If next_row is another day number row, stop
                is_next_day_row = any(
                    isinstance(cls._get_cell_val(sheet, next_row, col, merged_map), (int, float))
                    and 1 <= cls._get_cell_val(sheet, next_row, col, merged_map) <= 31
                    for col in col_indices
                )
                if is_next_day_row:
                    break

                for col, day_num in day_cells.items():
                    act_val = cls._get_cell_val(sheet, next_row, col, merged_map)
                    if act_val is None:
                        continue
                    act_text = str(act_val).strip()
                    if _is_decorative_or_label(act_text):
                        continue

                    try:
                        d_obj = date(target_year, target_month, day_num)
                    except ValueError:
                        continue

                    # Split multiline activities in single cell
                    lines = [l.strip() for l in act_text.split("\n") if l.strip()]
                    for line in lines:
                        if _is_decorative_or_label(line):
                            continue
                        events.append({
                            "source_sheet": sheet_name,
                            "source_cell": sheet.cell(row=next_row, column=col).coordinate,
                            "event_date": d_obj.isoformat(),
                            "title": line,
                            "event_type": _normalize_event_type(line),
                            "description": None,
                            "start_time": None,
                            "end_time": None,
                            "confidence": "high",
                            "is_ambiguous": False,
                            "ambiguity_options": [],
                            "import_key": f"{d_obj.isoformat()}:{line.lower()}",
                        })

                next_row += 1

            r = next_row

        return events

    @classmethod
    def _try_horizontal_matrix(
        cls,
        sheet,
        sheet_name: str,
        merged_map: Dict[Tuple[int, int], Any],
        sheet_month: Optional[int],
        sheet_year: Optional[int],
    ) -> List[Dict[str, Any]]:
        """
        Detects horizontal calendar matrices:
        Finds all rows containing horizontal sequences of dates (>= 3 dates per row),
        defines blocks between successive date rows, and extracts activities
        strictly from corresponding column cells within each block.
        """
        events: List[Dict[str, Any]] = []

        # 1. Detect all rows that contain at least 3 dates
        date_rows: List[Tuple[int, Dict[int, Tuple[date, bool, List[str]]]]] = []
        for r in range(1, sheet.max_row + 1):
            dates_in_row: Dict[int, Tuple[date, bool, List[str]]] = {}
            for c in range(1, sheet.max_column + 1):
                val = cls._get_cell_val(sheet, r, c, merged_map)
                d, is_ambig, ambig_opts = _parse_flexible_date(val, sheet_year, sheet_month)
                if d:
                    dates_in_row[c] = (d, is_ambig, ambig_opts)
            if len(dates_in_row) >= 3:
                date_rows.append((r, dates_in_row))

        if not date_rows:
            return []

        # 2. Process each date row as an independent calendar block
        for idx, (date_r, dates_dict) in enumerate(date_rows):
            # The activity search range is bounded by the next date row (if any) or sheet end
            next_date_r = date_rows[idx + 1][0] if idx + 1 < len(date_rows) else sheet.max_row + 1

            seen_origins: Set[Tuple[int, int]] = set()

            for r in range(date_r + 1, next_date_r):
                # Check if this row is an empty separator row
                row_has_content = any(
                    cls._get_cell_val(sheet, r, col, merged_map) is not None
                    for col in dates_dict.keys()
                )
                if not row_has_content:
                    continue

                for col, (d_obj, is_ambig, ambig_opts) in dates_dict.items():
                    top_r, top_c = cls._get_cell_origin(sheet, r, col, merged_map)
                    if (top_r, top_c) in seen_origins:
                        continue
                    seen_origins.add((top_r, top_c))

                    val = cls._get_cell_val(sheet, r, col, merged_map)
                    if val is None:
                        continue

                    # Rule 4: Never interpret another date cell as an activity
                    d_check, _, _ = _parse_flexible_date(val, sheet_year, sheet_month)
                    if d_check:
                        continue

                    act_text = str(val).strip()
                    if not act_text or len(act_text) < 2:
                        continue

                    # Rule 6: Skip Sunday markers and weekday names
                    cleaned_lower = act_text.lower()
                    if cleaned_lower == "sunday" or cleaned_lower in WEEKDAY_NAMES:
                        continue

                    if _is_decorative_or_label(act_text):
                        continue

                    # Rule 5: Do not use client names or category labels as descriptions
                    event_type = _normalize_event_type(act_text)
                    events.append({
                        "source_sheet": sheet_name,
                        "source_cell": sheet.cell(row=r, column=col).coordinate,
                        "event_date": d_obj.isoformat(),
                        "title": act_text,
                        "event_type": event_type,
                        "description": None,
                        "start_time": None,
                        "end_time": None,
                        "confidence": "high" if not is_ambig else "medium",
                        "is_ambiguous": is_ambig,
                        "ambiguity_options": ambig_opts,
                        "import_key": f"{d_obj.isoformat()}:{act_text.lower()}",
                    })

        return events

    @classmethod
    def _try_vertical_matrix(
        cls,
        sheet,
        sheet_name: str,
        merged_map: Dict[Tuple[int, int], Any],
        sheet_month: Optional[int],
        sheet_year: Optional[int],
    ) -> List[Dict[str, Any]]:
        """
        Detects matrix with dates down a column and category channels across columns.
        """
        events: List[Dict[str, Any]] = []

        # Find column that contains mostly dates
        date_col = None
        for c in range(1, min(6, sheet.max_column + 1)):
            date_count = 0
            for r in range(1, min(15, sheet.max_row + 1)):
                d, _, _ = _parse_flexible_date(
                    cls._get_cell_val(sheet, r, c, merged_map), sheet_year, sheet_month
                )
                if d:
                    date_count += 1
            if date_count >= 3:
                date_col = c
                break

        if not date_col:
            return []

        # Find category headers in row above first date or row 1
        first_date_row = None
        for r in range(1, sheet.max_row + 1):
            d, _, _ = _parse_flexible_date(
                cls._get_cell_val(sheet, r, date_col, merged_map), sheet_year, sheet_month
            )
            if d:
                first_date_row = r
                break

        if not first_date_row:
            return []

        header_row = max(1, first_date_row - 1)
        col_categories: Dict[int, str] = {}
        for c in range(1, sheet.max_column + 1):
            if c == date_col:
                continue
            val = str(cls._get_cell_val(sheet, header_row, c, merged_map) or "").strip()
            if val and not _is_decorative_or_label(val):
                col_categories[c] = val

        for r in range(first_date_row, sheet.max_row + 1):
            d_val = cls._get_cell_val(sheet, r, date_col, merged_map)
            d_obj, is_ambig, ambig_opts = _parse_flexible_date(d_val, sheet_year, sheet_month)
            if not d_obj:
                continue

            for c, cat in col_categories.items():
                act_val = cls._get_cell_val(sheet, r, c, merged_map)
                if not act_val:
                    continue
                act_text = str(act_val).strip()
                if _is_decorative_or_label(act_text):
                    continue

                events.append({
                    "source_sheet": sheet_name,
                    "source_cell": sheet.cell(row=r, column=c).coordinate,
                    "event_date": d_obj.isoformat(),
                    "title": act_text,
                    "event_type": _normalize_event_type(cat or act_text),
                    "description": f"Channel: {cat}" if cat else None,
                    "start_time": None,
                    "end_time": None,
                    "confidence": "high" if not is_ambig else "medium",
                    "is_ambiguous": is_ambig,
                    "ambiguity_options": ambig_opts,
                    "import_key": f"{d_obj.isoformat()}:{act_text.lower()}",
                })

        return events

    @staticmethod
    def generate_merge_preview(
        existing_events: List[Dict[str, Any]],
        detected_events: List[Dict[str, Any]],
        errors: List[Dict[str, Any]],
    ) -> Dict[str, Any]:
        """
        Matches detected events against existing records.
        Protects manual events, updates existing excel_import records, and inserts new events.
        """
        existing_map: Dict[str, Dict[str, Any]] = {}
        for ev in existing_events:
            key = f"{ev.get('event_date')}:{str(ev.get('title', '')).strip().lower()}"
            existing_map[key] = ev

        to_insert: List[Dict[str, Any]] = []
        to_update: List[Dict[str, Any]] = []
        to_skip: List[Dict[str, Any]] = []
        ambiguous_items: List[Dict[str, Any]] = []

        seen_in_import: Set[str] = set()
        items_for_preview: List[Dict[str, Any]] = []

        for idx, item in enumerate(detected_events):
            key = item["import_key"]
            item_id = f"item_{idx + 1}"

            if item.get("is_ambiguous"):
                ambiguous_items.append(item)

            # Deduplicate duplicate identical items within same workbook
            if key in seen_in_import:
                processed = {
                    **item,
                    "id": item_id,
                    "action": "skip",
                    "reason": "Duplicate activity in upload",
                    "included": False,
                }
                to_skip.append(processed)
                items_for_preview.append(processed)
                continue
            seen_in_import.add(key)

            existing = existing_map.get(key)
            if existing:
                source = existing.get("source", "manual")
                if source == "manual":
                    processed = {
                        **item,
                        "id": item_id,
                        "existing_id": existing["id"],
                        "action": "skip",
                        "reason": "Manual event protected (will not overwrite)",
                        "included": False,
                    }
                    to_skip.append(processed)
                    items_for_preview.append(processed)
                else:
                    processed = {
                        **item,
                        "id": item_id,
                        "existing_id": existing["id"],
                        "action": "update",
                        "reason": "Existing Excel-imported event",
                        "included": True,
                    }
                    to_update.append(processed)
                    items_for_preview.append(processed)
            else:
                processed = {
                    **item,
                    "id": item_id,
                    "action": "insert",
                    "reason": "New event",
                    "included": True,
                }
                to_insert.append(processed)
                items_for_preview.append(processed)

        return {
            "total_dates_detected": len({i["event_date"] for i in detected_events}),
            "total_activities_detected": len(detected_events),
            "total_rows": len(detected_events) + len(errors),
            "valid_rows": len(detected_events),
            "invalid_rows": len(errors),
            "to_insert_count": len(to_insert),
            "to_update_count": len(to_update),
            "to_skip_count": len(to_skip),
            "ambiguous_count": len(ambiguous_items),
            "invalid_count": len(errors),
            "items": items_for_preview,
            "to_insert": to_insert,
            "to_update": to_update,
            "to_skip": to_skip,
            "errors": errors,
        }

    @classmethod
    def parse_workbook(cls, contents: bytes):
        """Legacy compatibility wrapper for analyze_workbook."""
        analysis = cls.analyze_workbook(contents)
        return analysis["detected_events"], analysis["errors"]


# Backward compatibility alias
CalendarImportService = CalendarImportEngine

