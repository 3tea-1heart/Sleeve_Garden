import argparse
import json
import os
import sys
from pathlib import Path
from uuid import UUID

from .catalog import (DATA, ROOT, WORK, build, compare_candidates, format_batch, read,
                      read_batch, save, save_batch, select_mbids, validate)
from .growth import history, missing_artists, run_harvest
from .features import features_for_catalog
from .sources import Client, collect_releases, harvest, lookup, search


def main():
    p = argparse.ArgumentParser(description="Sleeve Garden · reviewed static collections")
    p.add_argument("action", choices=["build", "validate", "search", "collect", "releases",
                                      "select", "features", "harvest", "history"])
    p.add_argument("--mode", choices=["demo", "personal", "public"], default="public")
    p.add_argument("--seed", type=Path, default=DATA / "seeds.json")
    p.add_argument("--entity", choices=["artist", "release", "release-group"], default="release")
    p.add_argument("--query")
    p.add_argument("--id", help="history: stable catalog ID")
    p.add_argument("--artist", metavar="MBID",
                   help="releases: verified artist MBID to browse, e.g. from a reviewed seed")
    p.add_argument("--pages", type=int, default=0, metavar="0..100",
                   help="releases: page cap, 0 means until exhausted or budget runs out")
    p.add_argument("--batch", type=Path, help="select: candidate batch JSON to review")
    p.add_argument("--pick", nargs="*", type=int,
                   help="select: zero-based candidate indices to keep")
    p.add_argument("--out", type=Path,
                   help="select: workspace file to write the picked release MBIDs")
    p.add_argument("--compare", action="store_true",
                   help="select: flag candidates already in data/seeds.json")
    p.add_argument("--budget", type=int, default=6, choices=range(0, 31), metavar="0..30")
    p.add_argument("--quota", type=int, default=30, metavar="0..300",
                   help="harvest: request budget for one run, larger than --budget")
    p.add_argument("--fill-gaps", action="store_true", help="harvest: only unrepresented artists")
    p.add_argument("--resume", type=Path, help="harvest: continue pending artists from a prior report")
    p.add_argument("--roster", type=Path, default=DATA / "artists.json",
                   help="harvest: JSON list of {name, genre} artists")
    p.add_argument("--limit", type=int, default=0,
                   help="harvest: stop after this many albums (0 = no cap)")
    p.add_argument("--per-artist", type=int, default=0,
                   help="harvest: cap albums per artist (0 = no cap)")
    p.add_argument("--refresh", action="store_true")
    p.add_argument("--dry-run", action="store_true")
    args = p.parse_args()
    report = {"action": args.action, "mode": args.mode, "ok": False}
    client = None
    try:
        if args.action == "releases":
            if args.mode != "personal":
                p.error("use --mode personal for network access")
            if not args.artist:
                p.error("missing --artist MBID")
            UUID(args.artist)
            if not 0 <= args.pages <= 100:
                p.error("--pages must be between 0 and 100")
            if args.dry_run:
                print("network disabled · artist",args.artist,"· pages",
                      args.pages or "until exhausted","· budget",args.budget)
                return 0
            client = Client(WORK / "cache", os.getenv("SG_CONTACT",""), args.budget, args.refresh)
            doc = collect_releases(client, args.artist, args.pages)
            report.update(batch=str(save_batch(WORK, doc).relative_to(ROOT)),
                          status=doc["status"], stop=doc["stop"], count=len(doc["releases"]),
                          duplicates=doc["duplicates"], failed=doc["failed"],
                          unprocessed=doc["unprocessed"],
                          ok=doc["status"] == "complete")
        elif args.action == "select":
            if not args.batch:
                p.error("missing --batch")
            batch = read_batch(args.batch)
            report["mode"] = "local"
            chosen = []
            if args.pick is None:
                flags = (compare_candidates(batch["releases"], read(DATA / "seeds.json"))
                         if args.compare else None)
                print(format_batch(batch, flags))
            else:
                chosen = select_mbids(batch, args.pick)
                if args.out:
                    out = args.out.resolve()
                    if not out.is_relative_to(WORK.resolve()):
                        p.error("--out must stay inside workspace")
                    for reserved in ("public", "demo"):
                        if out.is_relative_to((WORK / reserved).resolve()):
                            p.error(f"--out must not point into workspace/{reserved}")
                    if not args.dry_run:
                        save(out, chosen)
                    label = "dry-run · selected" if args.dry_run else "selected"
                    print(f"{label} {len(chosen)} releases -> {out}")
                else:
                    print(json.dumps(chosen, ensure_ascii=False))
            report.update(batch=str(args.batch), pick=args.pick, out=str(args.out),
                          count=len(chosen), ok=True)
        elif args.action == "features":
            doc = features_for_catalog(read(DATA / "seeds.json"), read(DATA / "rights.json"), DATA)
            report["mode"] = "local"
            report.update(count=doc["count"], skipped=doc["skipped"])
            if args.dry_run:
                print(f"dry-run · {doc['count']} would be processed · "
                      f"{len(doc['skipped'])} skipped")
            else:
                save(WORK / "features.json", doc)
                print(f"features {doc['version']} · {doc['count']} processed · "
                      f"{len(doc['skipped'])} skipped -> workspace/features.json")
            report["ok"] = True
        elif args.action == "harvest":
            if args.mode != "personal":
                p.error("use --mode personal for network access")
            roster = read(args.resume)["retry"] if args.resume else read(args.roster)
            if args.fill_gaps:
                roster = missing_artists(roster)
            if not isinstance(roster, list) or not all(
                    isinstance(e, dict) and e.get("name") for e in roster):
                p.error("roster must be a list of {name, genre} objects")
            out = args.out.resolve() if args.out else None
            if out and (not out.is_relative_to(WORK.resolve()) or out.suffix != ".json"
                        or out.relative_to(WORK.resolve()).parts[0].lower() in
                        {"public", "personal", "demo", "reports", "batches", "cache"}):
                p.error("--out must be a private workspace JSON outside reserved folders")
            if not 0 <= args.quota <= 300 or min(args.limit, args.per_artist) < 0:
                p.error("quota must be 0..300 and caps non-negative")
            if args.dry_run:
                print(f"network disabled · {len(roster)} artists · quota {args.quota} · "
                      f"target {out or 'incremental bulk.json'}")
                return 0
            client = Client(WORK / "cache", os.getenv("SG_CONTACT", ""), args.quota, args.refresh)
            rep = run_harvest(client, roster, args.limit, args.per_artist, out)
            report.update({k: rep[k] for k in ("batch", "total", "failed", "status", "before",
                                               "new", "merged", "after", "sha256", "remaining", "searchRequests", "busyResponses")})
            report.update(ok=not rep["failed"])
        elif args.action == "history":
            if not args.id:
                p.error("history requires --id")
            rows = history(args.id, args.mode)
            print(json.dumps(rows, ensure_ascii=False, indent=2))
            report.update(count=len(rows), ok=bool(rows))
        elif args.action in ("search","collect"):
            if args.mode != "personal":
                p.error("use --mode personal for network access")
            if args.action == "search" and not args.query:
                p.error("missing --query")
            targets = read(args.seed) if args.action == "collect" else []
            if args.dry_run:
                print("network disabled · targets",len(targets) or 1,"· budget",args.budget)
                return 0
            client = Client(WORK / "cache", os.getenv("SG_CONTACT",""), args.budget, args.refresh)
            if args.action == "search":
                print(json.dumps(search(client,args.entity,args.query)["body"], ensure_ascii=False,indent=2))
            else:
                rows = [lookup(client, mid) for mid in dict.fromkeys(targets)]
                doc = build([], args.mode, extra=rows)
                report["count"] = len(doc["releases"])
            report["ok"] = True
        else:
            if args.action == "validate":
                doc = read(WORK / args.mode / "catalog.json")
                validate(doc)
                if doc["mode"] != args.mode:
                    raise ValueError("unexpected mode")
                from .catalog import digest
                for r in doc["releases"]:
                    if r["usage"]:
                        art = r["usage"]["artwork"]
                        if digest((WORK / args.mode / art["src"]).read_bytes()) != art["sha256"]:
                            raise ValueError("invalid exported asset")
            else:
                if args.mode == "personal":
                    seeds = read(args.seed)
                else:
                    if args.seed.resolve() != (DATA / "seeds.json").resolve():
                        p.error("custom seeds are personal until reviewed")
                    seeds = read(DATA / "seeds.json")
                    bulk = DATA / "bulk.json"
                    if bulk.exists():
                        seeds = seeds + read(bulk)
                doc = build(seeds, args.mode, args.dry_run)
            report["count"] = len(doc["releases"])
            report["ok"] = True
    except Exception as exc:
        report["error"] = str(exc)[:800]
    finally:
        if client:
            report.update(requests=client.calls, cacheHits=client.hits, events=client.events)
        if not args.dry_run and args.action not in ("select", "features"):
            save(WORK / "reports" / f"{args.mode}-{args.action}.json", report)
        elif not args.dry_run and args.action == "features":
            save(WORK / "reports" / "features.json", report)
    print(json.dumps(report, ensure_ascii=False),file=sys.stderr)
    return 0 if report["ok"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
