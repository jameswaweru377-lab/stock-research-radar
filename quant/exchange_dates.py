"""Reviewed NYSE dates. See docs/RADAR_REMEDIATION.md for annual releases."""
import calendar
from datetime import date, timedelta
from .ewom_capture import HOLIDAYS

CLOSED = {
    2020: "01-01 01-20 02-17 04-10 05-25 07-03 09-07 11-26 12-25",
    2021: "01-01 01-18 02-15 04-02 05-31 07-05 09-06 11-25 12-24",
    2022: "01-17 02-21 04-15 05-30 06-20 07-04 09-05 11-24 12-26",
    2023: "01-02 01-16 02-20 04-07 05-29 06-19 07-04 09-04 11-23 12-25",
    2024: "01-01 01-15 02-19 03-29 05-27 06-19 07-04 09-02 11-28 12-25",
    2025: "01-01 01-09 01-20 02-17 04-18 05-26 06-19 07-04 09-01 11-27 12-25",
    **HOLIDAYS,
}


def closed(day):
    return day.weekday() >= 5 or day.isoformat()[5:] in CLOSED.get(day.year, "").split()


def month_end(month):
    y, m = map(int, month.split("-"))
    if y not in CLOSED:
        raise ValueError("Missing exchange calendar")
    day = date(y, m, calendar.monthrange(y, m)[1])
    while closed(day):
        day -= timedelta(days=1)
    return day.isoformat()
