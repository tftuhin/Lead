#!/usr/bin/env python3
"""Score Barry's LinkedIn connections who are not yet in the Supernova list."""

from __future__ import annotations

import json
import re
from pathlib import Path

import pandas as pd

SRC = Path("/workspace/supernova/barry-connections-not-in-list.csv")
OUT = Path("/workspace/supernova/barry-warm-leads-scored.csv")
JSON_OUT = Path("/workspace/supernova/barry-warm-leads-page.json")

# --- title / company normalization ---

def clean(s) -> str:
    if pd.isna(s):
        return ""
    t = str(s).strip()
    if t.lower() in {"nan", "none", "null"}:
        return ""
    return t


def norm_title(s: str) -> str:
    t = s.lower()
    t = t.replace("&", " and ").replace("+", " and ").replace("/", " ").replace("|", " ")
    t = t.replace("–", " ").replace("—", " ").replace("-", " ")
    t = re.sub(r"[(),;:\[\]{}]", " ", t)
    t = re.sub(r"\s+", " ", t).strip()
    return t


# Exclude "vice president" from matching "president"
VICE_PRES = re.compile(
    r"\b(?:executive |senior |assistant |associate |regional |divisional |corporate )?"
    r"(?:vice|exec|sr\.?|evp|svp|avp)\s+presidents?\b"
    r"|\b(?:e|s|a)?vps?\b(?!\w)"
    r"|\bevps?\b|\bsvps?\b|\bavps?\b",
    re.I,
)

FOUNDER_PATTERNS = [
    (r"\bco\s*founders?\b", "co-founder"),
    (r"\bfounders?\b", "founder"),
    (r"\bfounding\s+(?:ceo|chief executive|partner|managing partner|general partner|member|director|engineer|team|member)\b", "founding role"),
    (r"\bchief executive(?:\s+officer)?\b", "CEO"),
    (r"\bceos?\b", "CEO"),
    (r"\bowners?\b", "owner"),
    (r"\bproprietors?\b", "owner"),
    (r"\bmanaging general partners?\b", "managing general partner"),
    (r"\bmanaging partners?\b", "managing partner"),
    (r"\bfounding partners?\b", "founding partner"),
    (r"\bgeneral partners?\b", "general partner"),
]

# president, but not vice/exec VP
PRESIDENT_RE = re.compile(r"\bpresidents?\b")

PRODUCT_OWNER_RE = re.compile(r"\b(?:product|project|account|brand|campaign|budget|process)\s+owners?\b")

QUALITY_PATTERNS = [
    (r"\bexited\b", "exited"),
    (r"\bafter(?: an)? exits?\b", "exited"),
    (r"\bexit(?:ed)?\s+founders?\b", "exited"),
    (r"\bacquir(?:ed|es|ing|sition)\b", "acquired"),
    (r"\bserial\b", "serial"),
    (r"\bangels?\b", "angel"),
    (r"\bprivate investors?\b", "investor"),
    (r"\binvestors?\b", "investor"),
    (r"\binvesting\b", "investor"),
    (r"\blimited partners?\b|\blps?\b", "LP"),
    (r"\bventure partners?\b", "venture partner"),
    (r"\bboard of (?:directors|advisors|advisers|trustees)\b", "board"),
    (r"\b(?:member of the |member )?boards?(?:\s+(?:member|director|chair|chairman|chairperson|advisor|adviser))?\b", "board"),
    (r"\bchairman\b|\bchairperson\b|\bboard chair\b|\bchair of the board\b", "board"),
    (r"\bsold (?:to|the company|my company|his company|her company)\b", "sold"),
]

INVESTOR_RELATIONS_RE = re.compile(r"\binvestor relations\b")

# Senior exec (Tier C) — after founder-like already assigned
CXO_PATTERNS = [
    (r"\bchief (?:operating|technology|technical|marketing|financial|product|revenue|information|data|commercial|people|human|growth|strategy|legal|sales|security|creative|content|customer|communication|communications|investment|innovation|digital|brand|experience|success|partnership|partnerships|business|medical|risk|admin|administrative|talent|design|research)(?:\s+officer)?\b", "CXO"),
    (r"\b(?:cto|coo|cfo|cmo|cpo|cio|cdo|cco|chro|ciso|cgo|cso|cao|cino)\b", "CXO"),
    (r"\bcro\b", "CXO"),  # chief revenue / risk officer; may false-hit rarely
    (r"\b(?:executive |senior |sr\.? |group |regional |associate |assistant |divisional |managing |area |national |global )?(?:vice[- ]?)?presidents?\b", "VP"),
    (r"\b(?:e|s|a)?vps?\b", "VP"),
    (r"\bevps?\b|\bsvps?\b|\bavps?\b", "VP"),
    (r"\bmanaging directors?\b", "managing director"),
    (r"\bexecutive directors?\b", "executive director"),
    (r"\b(?:senior |executive |sr\.? |managing |associate |assistant |regional |group |global |national |divisional )?(?:directors?)\b", "director"),
    (r"\bheads? of\b", "head of"),
    (r"\bchairm[ae]n\b|\bchairpersons?\b", "chair"),
]

# Fund / VC company signals. Avoid retail banks like Capital One.
FUND_COMPANY_RE = re.compile(
    r"\bventures?\b"
    r"|\bventure capital\b"
    r"|\bprivate equity\b"
    r"|\bgrowth equity\b"
    r"|\bfamily offices?\b"
    r"|\bangel (?:group|network|partners|fund|invest|investor|syndicate)\b"
    r"|\bseed (?:fund|capital|ventures?)\b"
    r"|\b(?:vc|pe) fund\b"
    r"|\bcapital (?:partners?|management|group)\b"
    r"|\binvestment(?:s)? (?:firm|fund|partners|group|management|office)\b"
    r"|\bpartners (?:ventures?|capital|fund|llc|llp|lp)\b"
    r"|\bfunders\b"
    r"|\bequity (?:partners|group|fund|management)\b",
    re.I,
)
FUND_COMPANY_END_RE = re.compile(
    r"\b(?:capital|partners|fund|equity)\s*$",
    re.I,
)
NOT_FUND_COMPANY_RE = re.compile(
    r"capital one"
    r"|partner(?:s)?hip"
    r"|\bconsult"
    r"|\blaw\b|\blegal\b|\battorney"
    r"|\bagency\b"
    r"|\bstudio\b"
    r"|\bsoftware\b"
    r"|\bhospital\b"
    r"|\buniversity\b|\bcollege\b"
    r"|\brestaurant\b"
    r"|\bmedia\b"
    r"|\bdesign\b",
    re.I,
)

FUND_TITLE_SENIOR_RE = re.compile(
    r"\b(?:managing )?general partners?\b"
    r"|\bmanaging partners?\b"
    r"|\bfounding partners?\b"
    r"|\bventure partners?\b"
    r"|\boperating partners?\b"
    r"|\blimited partners?\b"
    r"|\bprincipals?\b"
    r"|\bpartners?\b",
    re.I,
)
# "Partner" is only a fund-title signal when the company looks like a fund,
# or the title itself is GP / venture partner / founding partner / managing partner.
# Titles that almost always mean a fund role, even if the company name is unclear.
FUND_TITLE_ALWAYS_RE = re.compile(
    r"\b(?:managing )?general partners?\b"
    r"|\bventure partners?\b"
    r"|\boperating partners?\b"
    r"|\blimited partners?\b",
    re.I,
)
# Managing / founding partner is founder-like, and is a fund role only at a fund firm.
FUND_TITLE_IF_COMPANY_RE = re.compile(
    r"\bmanaging partners?\b"
    r"|\bfounding partners?\b"
    r"|\bprincipals?\b"
    r"|\bpartners?\b",
    re.I,
)
PARTNERSHIPS_ROLE_RE = re.compile(
    r"\bpartnerships?\b"
    r"|\bhr business partner\b"
    r"|\bbusiness partner\b"
    r"|\bsales partner\b"
    r"|\d+\s*partner",
    re.I,
)

STANDALONE_INVESTOR_RE = re.compile(
    r"\b(?:angel(?:\s+investor)?|private investor|investor|investing|limited partner|\blp\b)\b",
    re.I,
)


def find_labels(text: str, patterns) -> list[str]:
    hits = []
    for pat, label in patterns:
        if re.search(pat, text, re.I) and label not in hits:
            hits.append(label)
    return hits


def is_fund_company(company: str) -> bool:
    if not company:
        return False
    c = company.strip()
    if NOT_FUND_COMPANY_RE.search(c) and not re.search(r"\bventures?\b|\bventure capital\b|\bprivate equity\b|\bfamily offices?\b", c, re.I):
        # Capital One etc.
        if re.search(r"capital one", c, re.I):
            return False
        # still allow "* Ventures"
        if not re.search(r"\bventures?\b|\bventure capital\b|\bprivate equity\b|\bfamily offices?\b|\bgrowth equity\b", c, re.I):
            return False
    if FUND_COMPANY_RE.search(c):
        return True
    # "Foo Capital" / "Foo Partners" / "Foo Fund" as a firm name
    if FUND_COMPANY_END_RE.search(c) and not re.search(r"capital one", c, re.I):
        # Avoid "Human Capital", "Working Capital", "Partner" the person
        if re.search(r"\b(?:human|working|customer|social|intellectual)\s+capital\b", c, re.I):
            return False
        return True
    return False


def score_row(position: str, company: str) -> dict:
    raw_pos = position
    t = norm_title(position)
    c = company.strip()

    # Founder-like
    founder_hits: list[str] = []
    # Mask "advisor to CEOs/founders/the board" so those words are not treated as the person's title.
    t_no_advisor_to = re.sub(r"\badvisors? to\b.*$", " ", t)
    # mask vice-president so "president" does not fire
    t_masked = VICE_PRES.sub(" ", t_no_advisor_to)
    t_masked = PRODUCT_OWNER_RE.sub(" ", t_masked)
    founder_hits = find_labels(t_masked, FOUNDER_PATTERNS)
    if PRESIDENT_RE.search(t_masked) and "president" not in founder_hits and "CEO" not in founder_hits:
        # only if vice-president was masked out
        if not VICE_PRES.search(t) or PRESIDENT_RE.search(t_masked):
            # If original had only "Vice President", t_masked shouldn't have president
            if PRESIDENT_RE.search(t_masked):
                founder_hits.append("president")

    is_founder_like = len(founder_hits) > 0

    # Quality signals
    t_for_q = t
    if INVESTOR_RELATIONS_RE.search(t):
        t_for_q = INVESTOR_RELATIONS_RE.sub(" ", t)
    quality_hits = find_labels(t_for_q, QUALITY_PATTERNS)
    # "board" from "advisory board" is ok (listed as board signal)
    # Don't treat "partner" as a quality signal by itself (already not in list)

    # Fund / VC flag
    fund_reasons: list[str] = []
    company_is_fund = is_fund_company(c)
    if company_is_fund:
        fund_reasons.append("company looks like a fund/VC")

    title_is_senior_fund = bool(FUND_TITLE_ALWAYS_RE.search(t)) and not PARTNERSHIPS_ROLE_RE.search(t)
    partner_at_fund = False
    if company_is_fund and FUND_TITLE_IF_COMPANY_RE.search(t) and not PARTNERSHIPS_ROLE_RE.search(t):
        partner_at_fund = True
    if title_is_senior_fund:
        fund_reasons.append("senior fund title")
    if partner_at_fund and "senior fund title" not in fund_reasons:
        fund_reasons.append("partner or principal at a fund/VC")

    is_fund_vc = len(fund_reasons) > 0

    # Senior exec
    # Don't let CEO match CXO; founder-like already captured CEO
    t_for_exec = re.sub(r"\bchief executive(?:\s+officer)?\b|\bceos?\b", " ", t)
    exec_hits = find_labels(t_for_exec, CXO_PATTERNS)
    # If the only "director" hit is "board director", keep it but it's also a board signal
    is_senior_exec = len(exec_hits) > 0

    # Standalone investor (title is essentially an investor/angel/LP, maybe plus advisor)
    standalone_investor = bool(STANDALONE_INVESTOR_RE.search(t)) and not INVESTOR_RELATIONS_RE.search(t)

    # Tier rules
    reason_parts: list[str] = []
    tier = "Low"

    senior_fund_role = title_is_senior_fund or partner_at_fund

    if is_founder_like and quality_hits:
        tier = "A"
        reason_parts.append("founder/CEO-type title: " + ", ".join(founder_hits))
        reason_parts.append("quality signal: " + ", ".join(quality_hits))
        reason_parts.append("title only; exit not verified")
    elif standalone_investor and not is_founder_like:
        tier = "A"
        reason_parts.append("investor/angel/LP title: " + ( ", ".join(quality_hits) if quality_hits else "investor"))
        reason_parts.append("title does not show a founder exit")
    elif senior_fund_role:
        tier = "A"
        reason_parts.append("senior role at a fund/VC" if company_is_fund or partner_at_fund else "senior fund-style title: " + ", ".join(founder_hits or ["partner"]))
        if is_founder_like:
            reason_parts.append("also founder/CEO-type: " + ", ".join(founder_hits))
        reason_parts.append("possible LP or referral partner; exit not verified")
    elif is_founder_like:
        tier = "B"
        reason_parts.append("founder/CEO-type title: " + ", ".join(founder_hits))
        reason_parts.append("no exit/investor/board words in the title")
    elif is_senior_exec:
        tier = "C"
        reason_parts.append("senior exec title: " + ", ".join(exec_hits))
        reason_parts.append("company stage not verified")
        if quality_hits:
            reason_parts.append("also: " + ", ".join(quality_hits))
    elif quality_hits and "board" in quality_hits:
        tier = "C"
        reason_parts.append("board role: " + ", ".join(quality_hits))
        reason_parts.append("not a founder title")
    else:
        tier = "Low"
        if t:
            reason_parts.append("title is not founder, CEO, senior exec, investor, or fund partner")
        else:
            reason_parts.append("no title given")

    if is_fund_vc:
        reason_parts.append("fund/VC flag: " + "; ".join(fund_reasons))

    return {
        "tier": tier,
        "reason": "; ".join(reason_parts),
        "is_fund_vc": is_fund_vc,
        "fund_vc_reason": "; ".join(fund_reasons),
        "quality_signals": ", ".join(quality_hits),
        "founder_signals": ", ".join(founder_hits),
        "exec_signals": ", ".join(exec_hits),
        "is_founder_like_scored": is_founder_like,
    }


def main() -> None:
    df = pd.read_csv(SRC)
    assert len(df) == 6901, len(df)

    scored = df.apply(lambda r: pd.Series(score_row(clean(r["Position"]), clean(r["Company"]))), axis=1)
    out = pd.concat([df, scored], axis=1)

    dates = pd.to_datetime(out["Connected On"], format="%d %b %Y", errors="coerce")
    out["connected_year"] = dates.dt.year.astype("Int64")

    # Stable lead id: LinkedIn URL if present, else synthetic
    def make_id(i, url, first, last, company):
        u = clean(url)
        if u:
            return u.rstrip("/").lower()
        return f"noid:{i}:{clean(first).lower()}:{clean(last).lower()}:{clean(company).lower()}"

    out["lead_id"] = [
        make_id(i, r["URL"], r["First Name"], r["Last Name"], r["Company"])
        for i, r in df.iterrows()
    ]

    col_order = list(df.columns) + [
        "tier",
        "reason",
        "is_fund_vc",
        "fund_vc_reason",
        "quality_signals",
        "founder_signals",
        "exec_signals",
        "is_founder_like_scored",
        "connected_year",
        "lead_id",
    ]
    out = out[col_order]
    out.to_csv(OUT, index=False)

    print("=== TIER COUNTS ===")
    print(out["tier"].value_counts().reindex(["A", "B", "C", "Low"]).to_string())
    print("\nFund/VC flagged:", int(out["is_fund_vc"].sum()))
    print("Fund/VC by tier:")
    print(out.groupby("tier")["is_fund_vc"].sum().reindex(["A", "B", "C", "Low"]).to_string())

    print("\n=== Tier A sample titles ===")
    print(out.loc[out["tier"] == "A", "Position"].value_counts().head(25).to_string())
    print("\n=== Tier B sample titles ===")
    print(out.loc[out["tier"] == "B", "Position"].value_counts().head(15).to_string())
    print("\n=== Tier C sample titles ===")
    print(out.loc[out["tier"] == "C", "Position"].value_counts().head(15).to_string())
    print("\n=== Low sample titles ===")
    print(out.loc[out["tier"] == "Low", "Position"].fillna("(blank)").value_counts().head(15).to_string())

    # Possible mis-tiers: founder_like True but Low
    fl = out["founder_like"].astype(str).str.lower().isin(["true", "1", "yes"])
    print("\n=== original founder_like=True but our tier=Low ===", int((fl & (out["tier"] == "Low")).sum()))
    print(out.loc[fl & (out["tier"] == "Low"), "Position"].fillna("(blank)").value_counts().head(20).to_string())
    print("\n=== original founder_like=False but our tier A/B ===")
    ab = out["tier"].isin(["A", "B"])
    print(int((~fl & ab).sum()))
    print(out.loc[~fl & ab, "Position"].fillna("(blank)").value_counts().head(20).to_string())

    # Page payload: A+B+C only, no emails/phones
    page = out[out["tier"].isin(["A", "B", "C"])].copy()
    # sort: A, B, C then year desc, name
    page["tier_rank"] = page["tier"].map({"A": 0, "B": 1, "C": 2})
    page["sort_name"] = (page["Last Name"].fillna("").astype(str) + " " + page["First Name"].fillna("").astype(str)).str.lower()
    page = page.sort_values(["tier_rank", "connected_year", "sort_name"], ascending=[True, False, True])

    records = []
    for _, r in page.iterrows():
        first = clean(r["First Name"])
        last = clean(r["Last Name"])
        name = (first + " " + last).strip() or "(no name)"
        records.append({
            "id": r["lead_id"],
            "name": name,
            "position": clean(r["Position"]),
            "company": clean(r["Company"]),
            "tier": r["tier"],
            "reason": r["reason"],
            "connectedOn": clean(r["Connected On"]),
            "year": int(r["connected_year"]) if pd.notna(r["connected_year"]) else None,
            "url": clean(r["URL"]),
            "fund": bool(r["is_fund_vc"]),
        })

    JSON_OUT.write_text(json.dumps(records, ensure_ascii=False, separators=(",", ":")))
    size = JSON_OUT.stat().st_size
    print(f"\nPage JSON rows: {len(records)}  size: {size:,} bytes")
    print("Saved", OUT)
    print("Saved", JSON_OUT)

    # Year distribution for A+B+C
    print("\nYears in page set:")
    print(page["connected_year"].value_counts().sort_index().to_string())


if __name__ == "__main__":
    main()
