/** The part of PostgREST that campaigns use, on rows in memory. */
export function campaignMemoryRest(tables) {
  let sequence = 0;
  const defaults = {
    workspace_campaigns: () => ({ status: "draft", released_at: null, updated_at: `v${++sequence}` }),
    workspace_campaign_recipients: () => ({ status: "open" }),
  };
  return async (input, { method = "GET", body } = {}) => {
    const url = new URL(input);
    const name = url.pathname.split("/").pop();
    const rows = tables[name];
    if (!rows) return Response.json({ code: "PGRST205" }, { status: 404 });
    const filters = [...url.searchParams].filter(([key]) => !["select", "order", "limit", "offset"].includes(key));
    const matches = rows.filter((row) => filters.every(([key, value]) => `eq.${row[key]}` === value));
    let result = matches;
    if (method === "POST") {
      result = [JSON.parse(body)].flat().map((values) => ({
        id: `00000000-0000-4000-9000-${String(++sequence).padStart(12, "0")}`,
        created_at: new Date(Date.now() + sequence).toISOString(),
        ...defaults[name](),
        ...values,
      }));
      rows.push(...result);
    } else if (method === "PATCH") {
      for (const row of matches) Object.assign(row, JSON.parse(body), row.updated_at ? { updated_at: `v${++sequence}` } : {});
    } else if (method === "DELETE") {
      tables[name] = rows.filter((row) => !matches.includes(row));
    } else {
      const offset = Number(url.searchParams.get("offset") ?? 0);
      result = matches.slice(offset, offset + Number(url.searchParams.get("limit") ?? 1000));
      return Response.json(result, { headers: { "content-range": `${offset}-${offset + result.length}/${matches.length}` } });
    }
    return Response.json(result.map(({ id }) => ({ id })));
  };
}
