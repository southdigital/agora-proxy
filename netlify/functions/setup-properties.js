// One-time setup endpoint: open this in a browser to create the two custom
// HubSpot contact properties the contact form needs. Idempotent — properties
// that already exist are reported as "exists" rather than re-created.
//
// Uses HUBSPOT_PRIVATE_APP_TOKEN from the Netlify environment.
// Requires the Private App scope: crm.schemas.contacts.write
//
// Open: https://<site>/api/setup-properties
// (Optional) set SETUP_SECRET in env, then call /api/setup-properties?secret=...

const PROPERTIES_URL = "https://api.hubapi.com/crm/v3/properties/contacts";

const CUSTOM_PROPERTIES = [
  {
    name: "value_chain_position",
    label: "Where do you sit in the value chain?",
    type: "string",
    fieldType: "textarea",
    groupName: "contactinformation",
  },
  {
    name: "top_operational_workflow",
    label: "What workflow consumes the most operational time for your team?",
    type: "string",
    fieldType: "textarea",
    groupName: "contactinformation",
  },
];

function json(statusCode, body) {
  // Full response logging — visible in Netlify Functions logs.
  console.log("[setup-properties] response", statusCode, JSON.stringify(body));
  return {
    statusCode,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body, null, 2),
  };
}

// Strip accidental wrapping quotes and surrounding whitespace/newlines that
// commonly sneak in when a token is pasted into a dashboard env field.
function sanitizeToken(raw) {
  if (!raw) return "";
  return raw.trim().replace(/^['"]|['"]$/g, "").trim();
}

exports.handler = async (event) => {
  const rawToken = process.env.HUBSPOT_PRIVATE_APP_TOKEN;
  const token = sanitizeToken(rawToken);
  if (!token) {
    return json(500, { ok: false, error: "Missing HUBSPOT_PRIVATE_APP_TOKEN env var" });
  }

  // Safe diagnostics: /api/setup-properties?debug=1
  // Reveals only length + a short prefix so we can spot a malformed value.
  if ((event.queryStringParameters || {}).debug) {
    return json(200, {
      ok: true,
      debug: {
        rawLength: rawToken ? rawToken.length : 0,
        sanitizedLength: token.length,
        prefix: token.slice(0, 7),
        startsWithPat: token.startsWith("pat-"),
        hadWhitespaceOrQuotes: rawToken !== token,
      },
    });
  }

  // Optional shared-secret guard.
  const requiredSecret = process.env.SETUP_SECRET;
  if (requiredSecret) {
    const provided = (event.queryStringParameters || {}).secret;
    if (provided !== requiredSecret) {
      return json(401, { ok: false, error: "Unauthorized" });
    }
  }

  const results = [];

  for (const prop of CUSTOM_PROPERTIES) {
    try {
      const res = await fetch(PROPERTIES_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(prop),
      });

      if (res.ok) {
        results.push({ name: prop.name, status: "created" });
        continue;
      }

      const err = await res.json().catch(() => ({}));
      const message = err.message || "";

      if (res.status === 409 || message.toLowerCase().includes("already exists")) {
        results.push({ name: prop.name, status: "exists" });
        continue;
      }

      results.push({
        name: prop.name,
        status: "error",
        httpStatus: res.status,
        message: message || "Unknown error",
      });
    } catch (e) {
      results.push({ name: prop.name, status: "error", message: String(e) });
    }
  }

  const hadError = results.some((r) => r.status === "error");
  return json(hadError ? 502 : 200, { ok: !hadError, results });
};
