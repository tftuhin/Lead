import { COUNTS, OUTREACH, STATUS_EVENT, personHref } from "./data";
import {
  Avatar,
  BackToTop,
  Button,
  Floating,
  Grid,
  Input,
  Metrics,
  Page,
  Section,
  Select,
  Status,
  Table,
  Text,
  Toggle,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "./ui";

type OutreachStatus =
  | "Not contacted"
  | "Message sent"
  | "Replied"
  | "Call booked"
  | "Not a fit";

type FitFilter = "all" | "0" | "1" | "2" | "3";
type Fit = 0 | 1 | 2 | 3;

/** name, position, company, fit, reasonIndex, linkedinSlug, inSn, year, location, locationConfidence */
type Lead = [string, string, string, Fit, number, string, 0 | 1, number, string, string];

const LINKEDIN = "https://www.linkedin.com/in/";
const PAGE_SIZE = 50;
const STORAGE_KEY = "supernova-barry-warm-leads-status-v1";
const FIT_LABEL = ["Best fit", "Good fit", "Maybe", "Lower"] as const;

const REASONS: string[] = [];
const reasonIndex = new Map<string, number>();
const LEADS: Lead[] = OUTREACH.map((p) => {
  const reason = p.fit_reason ?? "";
  if (!reasonIndex.has(reason)) {
    reasonIndex.set(reason, REASONS.length);
    REASONS.push(reason);
  }
  return [
    p.name ?? "",
    p.position ?? "",
    p.company ?? "",
    (p.fit ?? 3) as Fit,
    reasonIndex.get(reason)!,
    p.linkedin_url ?? "",
    0,
    Number(p.connected_year) || 0,
    p.location ?? "",
    p.location_confidence ?? "",
  ];
});

const STATUSES: OutreachStatus[] = [
  "Not contacted",
  "Message sent",
  "Replied",
  "Call booked",
  "Not a fit",
];

const SORT_OPTIONS = [
  { value: "priority", label: "Best fit first" },
  { value: "not-in", label: "Not in Supernova first" },
  { value: "newest", label: "Newest connection" },
  { value: "oldest", label: "Oldest connection" },
  { value: "name", label: "Name" },
  { value: "company", label: "Company" },
] as const;

type SortKey = (typeof SORT_OPTIONS)[number]["value"];

function isFundReason(reason: string): boolean {
  return reason.includes("fund or VC");
}

function profileUrl(slug: string): string {
  if (!slug) return "";
  return slug.startsWith("http") ? slug : LINKEDIN + slug;
}

function statusKey(name: string, position: string, company: string, slug: string): string {
  const url = profileUrl(slug);
  return url || `noslug:${name}|${position}|${company}`;
}

function statusOf(
  map: Record<string, OutreachStatus>,
  key: string,
): OutreachStatus {
  return map[key] ?? "Not contacted";
}

function usePersistedStatuses(): [
  Record<string, OutreachStatus>,
  (key: string, status: OutreachStatus) => void,
] {
  const [map, setMap] = useState<Record<string, OutreachStatus>>({});
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, OutreachStatus>;
        if (parsed && typeof parsed === "object") {
          setMap(parsed);
        }
      }
    } catch {
      // Keep the empty map if this browser blocks storage.
    }
    setReady(true);
    const reload = () => {
      try {
        const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
        if (parsed && typeof parsed === "object") setMap(parsed);
      } catch {
        // Ignore unreadable storage.
      }
    };
    window.addEventListener(STATUS_EVENT, reload);
    return () => window.removeEventListener(STATUS_EVENT, reload);
  }, []);

  useEffect(() => {
    if (!ready) return;
    try {
      const next = JSON.stringify(map);
      // Only write (and tell the other tabs) when something actually changed.
      if (localStorage.getItem(STORAGE_KEY) !== next) {
        localStorage.setItem(STORAGE_KEY, next);
        window.dispatchEvent(new Event(STATUS_EVENT));
      }
    } catch {
      // Session-only if storage is blocked.
    }
  }, [map, ready]);

  const setStatus = useCallback((key: string, status: OutreachStatus) => {
    setMap((prev) => {
      const next = { ...prev };
      if (status === "Not contacted") {
        delete next[key];
      } else {
        next[key] = status;
      }
      return next;
    });
  }, []);

  return [map, setStatus];
}

function confidenceTone(confidence: string): "success" | "warning" | undefined {
  if (confidence.startsWith("High") || confidence.startsWith("Medium-High")) return "success";
  if (confidence.includes("conflicting") || confidence.startsWith("Low")) return "warning";
  return undefined;
}

function fitTone(fit: Fit): "success" | "warning" | undefined {
  if (fit === 0) return "success";
  if (fit === 1) return "warning";
  return undefined;
}

export default function SupernovaWarmLeads() {
  const [fitFilter, setFitFilter] = useState<FitFilter>("all");
  const [query, setQuery] = useState("");
  const [year, setYear] = useState("All");
  const [sortKey, setSortKey] = useState<SortKey>("priority");
  const [statusFilter, setStatusFilter] = useState<"All" | OutreachStatus>(
    "All",
  );
  const [fundOnly, setFundOnly] = useState(false);
  const [page, setPage] = useState(0);
  const [statuses, setStatus] = usePersistedStatuses();

  const leads = LEADS;
  const reasons = REASONS;

  const notInCount = useMemo(
    () => leads.filter((lead) => lead[6] === 0).length,
    [leads],
  );
  const fitCounts = useMemo(() => {
    const counts = [0, 0, 0, 0];
    for (const lead of leads) counts[lead[3]] += 1;
    return counts;
  }, [leads]);

  const yearOptions = useMemo(
    () => [
      "All",
      ...Array.from(new Set(leads.map((lead) => lead[7]).filter((y) => y > 0)))
        .sort((a, b) => b - a)
        .map(String),
    ],
    [leads],
  );

  const fitOptions = useMemo(
    () => [
      { value: "all" as const, label: `All fits (${leads.length.toLocaleString()})` },
      { value: "0" as const, label: `Best fit (${fitCounts[0].toLocaleString()})` },
      { value: "1" as const, label: `Good fit (${fitCounts[1].toLocaleString()})` },
      { value: "2" as const, label: `Maybe (${fitCounts[2].toLocaleString()})` },
      { value: "3" as const, label: `Lower (${fitCounts[3].toLocaleString()})` },
    ],
    [leads.length, fitCounts],
  );

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const rows = leads.filter((lead) => {
      const [name, position, company, fit, reasonIndex, slug, inSn, leadYear, location] =
        lead;
      const reason = reasons[reasonIndex] ?? "";
      if (fitFilter !== "all" && String(fit) !== fitFilter) return false;
      if (year !== "All" && String(leadYear) !== year) return false;
      if (fundOnly && !isFundReason(reason)) return false;
      const key = statusKey(name, position, company, slug);
      if (statusFilter !== "All" && statusOf(statuses, key) !== statusFilter) {
        return false;
      }
      if (needle) {
        const hay =
          `${name} ${position} ${company} ${location} ${FIT_LABEL[fit]} ${reason}`.toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });

    const sorted = rows.slice();
    sorted.sort((a, b) => {
      if (sortKey === "name") return a[0].localeCompare(b[0]);
      if (sortKey === "company") return a[2].localeCompare(b[2]);
      if (sortKey === "newest") {
        return (b[7] || 0) - (a[7] || 0) || a[0].localeCompare(b[0]);
      }
      if (sortKey === "oldest") {
        const ay = a[7] || 9999;
        const by = b[7] || 9999;
        return ay - by || a[0].localeCompare(b[0]);
      }
      if (sortKey === "not-in") {
        return a[6] - b[6] || a[3] - b[3] || (b[7] || 0) - (a[7] || 0) || a[0].localeCompare(b[0]);
      }
      return a[3] - b[3] || a[6] - b[6] || (b[7] || 0) - (a[7] || 0) || a[0].localeCompare(b[0]);
    });
    return sorted;
  }, [
    leads,
    reasons,
    fitFilter,
    query,
    year,
    sortKey,
    statusFilter,
    fundOnly,
    statuses,
  ]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const start = safePage * PAGE_SIZE;
  const visible = filtered.slice(start, start + PAGE_SIZE);

  useEffect(() => {
    setPage(0);
  }, [fitFilter, query, year, sortKey, statusFilter, fundOnly]);

  const statusCounts = useMemo(() => {
    const counts: Record<OutreachStatus, number> = {
      "Not contacted": 0,
      "Message sent": 0,
      Replied: 0,
      "Call booked": 0,
      "Not a fit": 0,
    };
    for (const lead of leads) {
      counts[statusOf(statuses, statusKey(lead[0], lead[1], lead[2], lead[5]))] += 1;
    }
    return counts;
  }, [statuses, leads]);

  const marked = leads.length - statusCounts["Not contacted"];

  const tableRows = visible.map((lead) => {
    const [name, position, company, fit, reasonIndex, slug, inSn, leadYear, location, confidence] =
      lead;
    const reason = reasons[reasonIndex] ?? "";
    const key = statusKey(name, position, company, slug);
    const url = profileUrl(slug);
    const companyLabel = isFundReason(reason)
      ? `${company || "—"} · Fund or VC`
      : company || "—";
    const link = url ? (
      <a href={url} target="_blank" rel="noopener noreferrer">
        Open profile
      </a>
    ) : (
      "No profile"
    );
    const person = (
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <Avatar name={name || "?"} size={32} profileUrl={profileUrl(slug)} />
        <a className="person-link" href={personHref(slug)}>{name || "(no name)"}</a>
      </div>
    );
    const badge = inSn ? (
      <Status tone="success">In Supernova</Status>
    ) : (
      <Status tone="warning">No match found</Status>
    );
    const tone = fitTone(fit);
    return [
      person,
      position || "—",
      companyLabel,
      location ? (
        <div className="location-cell">
          <span>{location}</span>
          {confidence && <Status tone={confidenceTone(confidence)}>{confidence}</Status>}
        </div>
      ) : confidence ? (
        <span className="muted">Not found</span>
      ) : (
        "—"
      ),
      badge,
      tone
        ? { text: FIT_LABEL[fit], tone }
        : FIT_LABEL[fit],
      reason || "—",
      leadYear ? String(leadYear) : "—",
      link,
      <Select
        options={STATUSES}
        value={statusOf(statuses, key)}
        onChange={(value) => setStatus(key, value)}
      />,
    ];
  });

  const columns = [
    "Name",
    "Position",
    "Company",
    "Location",
    "Supernova",
    "Fit",
    "Reason",
    "Connected",
    "LinkedIn",
    "Status",
  ];

  const rangeLabel =
    filtered.length === 0
      ? "No people match these filters."
      : `Showing ${start + 1}–${start + visible.length} of ${filtered.length.toLocaleString()}.`;

  return (
    <Page
      title="Founder network — outreach list"
      summary={`${COUNTS.outreach.toLocaleString()} of Barry’s LinkedIn connections with no matching profile URL or name in Supernova. ${COUNTS.confirmed.toLocaleString()} profile matches excluded; ${COUNTS.review.toLocaleString()} possible name matches held for review.`}
      width="wide"
      minimalBranding
    >
      <Metrics
        metrics={[
          {
            value: notInCount.toLocaleString(),
            label: "Outreach candidates",
            detail: "Barry’s connections with no match in the supplied Supernova database",
            tone: "warning",
          },
          {
            value: leads.length.toLocaleString(),
            label: "Everyone on this page",
            detail: `${fitCounts[0].toLocaleString()} Best fit, ${fitCounts[1].toLocaleString()} Good fit, ${fitCounts[2].toLocaleString()} Maybe, ${fitCounts[3].toLocaleString()} Lower`,
          },
        ]}
      />

      <Section caption={rangeLabel}>
        <Grid columns={4} plain>
          <Input
            label="Search"
            value={query}
            onChange={setQuery}
            placeholder="Name, title, company, location, or reason"
          />
          <Select
            label="Fit"
            options={[...fitOptions]}
            value={fitFilter}
            onChange={setFitFilter}
          />
          <Select
            label="Connected year"
            options={yearOptions}
            value={year}
            onChange={setYear}
          />
          <Select
            label="Sort by"
            options={[...SORT_OPTIONS]}
            value={sortKey}
            onChange={setSortKey}
          />
          <Select
            label="Outreach status"
            options={["All", ...STATUSES]}
            value={statusFilter}
            onChange={setStatusFilter}
          />
        </Grid>
        <Toggle
          label="Only show people at a fund or VC"
          value={fundOnly}
          onChange={setFundOnly}
        />
        {marked > 0 ? (
          <Text>
            Outreach marked in this browser: {statusCounts["Message sent"]} message sent, {statusCounts["Replied"]} replied, {statusCounts["Call booked"]} call booked, {statusCounts["Not a fit"]} not a fit. {statusCounts["Not contacted"]} still not contacted.
          </Text>
        ) : (
          <Text>
            No outreach status has been marked in this browser yet. Every person starts as Not contacted.
          </Text>
        )}
        {filtered.length > 0 ? (
          <Table
            columns={columns}
            rows={tableRows}
            emphasis={0}
            align={columns.map((col) => (col === "Connected" ? "end" : "start"))}
          />
        ) : (
          <Text>Try a wider search, or clear a filter.</Text>
        )}
        <Grid columns={3} plain>
          <Button
            label="Previous"
            onClick={() => setPage((p) => Math.max(0, p - 1))}
            disabled={safePage <= 0}
          />
          <Text>
            Page {safePage + 1} of {pageCount}
          </Text>
          <Button
            label="Next"
            onClick={() => setPage((p) => Math.min(pageCount - 1, p + 1))}
            disabled={safePage >= pageCount - 1}
          />
        </Grid>
      </Section>

      <Floating edge="bottom" align="end">
        <BackToTop />
      </Floating>
    </Page>
  );
}


