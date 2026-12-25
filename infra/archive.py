"""Export quotidien UTC, rattrapage des journées incomplètes et vérification avant publication."""
import hashlib
import json
import os
from datetime import datetime, timezone
from pathlib import Path
from tempfile import TemporaryDirectory

import duckdb
import psycopg

DAY = 86_400_000
root = Path(os.environ.get("ARCHIVE_DIR", "/archive"))


def digest(path):
    with path.open("rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest()


def export_day(db, analytics, start, count):
    date = datetime.fromtimestamp(start / 1000, timezone.utc).date().isoformat()
    target = root / f"{date}.parquet"
    manifest = target.with_suffix(".json")
    if manifest.exists() and target.exists():
        previous = json.loads(manifest.read_text())
        if previous["rows"] == count and previous["sha256"] == digest(target):
            return False
    with TemporaryDirectory(dir=root) as tmp:
        csv = Path(tmp) / "samples.csv"
        output = Path(tmp) / "samples.parquet"
        with db.cursor() as cursor, csv.open("wb") as file:
            with cursor.copy(
                "COPY (SELECT metric, time, value FROM samples WHERE time >= %s AND time < %s "
                "ORDER BY metric, time) TO STDOUT WITH (FORMAT CSV)", (start, start + DAY)
            ) as data:
                for block in data:
                    file.write(block)
        analytics.read_csv(str(csv), header=False, columns={
            "metric": "VARCHAR", "received_at_ms": "BIGINT", "value": "DOUBLE"
        }).write_parquet(str(output), compression="zstd")
        rows, first, last = analytics.execute(
            "SELECT count(*), min(received_at_ms), max(received_at_ms) FROM read_parquet(?)",
            [str(output)],
        ).fetchone()
        if rows != count or not (start <= first <= last < start + DAY):
            raise ValueError(f"Archive incohérente pour {date}")
        info = Path(tmp) / "manifest.json"
        info.write_text(json.dumps(dict(schema=1, station="hollyweather", rows=rows,
                                        first=first, last=last, sha256=digest(output))))
        output.replace(target)
        info.replace(manifest)
    return True


with psycopg.connect() as db, duckdb.connect(config={"threads": 1, "memory_limit": "192MB"}) as analytics:
    db.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY")
    days = db.execute(
        "SELECT bucket / %s, sum(n) FROM summary GROUP BY 1 ORDER BY 1", (DAY,)
    ).fetchall()
    written = sum(export_day(db, analytics, day * DAY, int(count)) for day, count in days)
    print(f"{len(days)} journées vérifiées, {written} archives écrites")
