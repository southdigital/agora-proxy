// Netlify serverless function: accepts a contact form submission and creates/updates
// a contact in HubSpot CRM via the Private App token.
//
// Required env var: HUBSPOT_PRIVATE_APP_TOKEN
// Optional env var: ALLOWED_ORIGIN  (CORS origin, defaults to "*")

const HUBSPOT_CONTACTS_URL = "https://api.hubapi.com/crm/v3/objects/contacts";

// Maps incoming form field -> HubSpot contact property internal name.
// The two open-ended questions use custom properties created by
// scripts/create-hubspot-properties.js
const FIELD_DEFS = [
  { key: "fullName", label: "Full Name", required: true },
  { key: "company", label: "Company", property: "company", required: true },
  { key: "workEmail", label: "Work Email", property: "email", required: true },
  { key: "role", label: "Your role", property: "jobtitle", required: true },
  {
    key: "valueChain",
    label: "Where do you sit in the value chain?",
    property: "value_chain_position",
    required: true,
  },
  {
    key: "topWorkflow",
    label: "What workflow consumes the most operational time for your team?",
    property: "top_operational_workflow",
    required: true,
  },
];

function corsHeaders(origin) {
  return {
    "Access-Control-Allow-Origin": origin || "*",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Content-Type": "application/json",
  };
}

function json(statusCode, body, origin) {
  // Full response logging — visible in Netlify Functions logs.
  console.log("[submit-contact] response", statusCode, JSON.stringify(body));
  return { statusCode, headers: corsHeaders(origin), body: JSON.stringify(body) };
}

// Very light email sanity check — HubSpot does its own validation too.
function isEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function splitName(fullName) {
  const parts = fullName.trim().split(/\s+/);
  const firstname = parts.shift() || "";
  const lastname = parts.join(" ");
  return { firstname, lastname };
}

exports.handler = async (event) => {
  const origin = process.env.ALLOWED_ORIGIN || "*";

  if (event.httpMethod === "OPTIONS") {
    return { statusCode: 204, headers: corsHeaders(origin), body: "" };
  }

  if (event.httpMethod !== "POST") {
    return json(405, { error: "Method not allowed" }, origin);
  }

  // Strip accidental wrapping quotes / whitespace pasted into the env value.
  const token = (process.env.HUBSPOT_PRIVATE_APP_TOKEN || "")
    .trim()
    .replace(/^['"]|['"]$/g, "")
    .trim();
  if (!token) {
    console.error("Missing HUBSPOT_PRIVATE_APP_TOKEN env var");
    return json(500, { error: "Server is not configured" }, origin);
  }

  // Parse body (supports JSON and url-encoded form posts).
  let data;
  try {
    const contentType = event.headers["content-type"] || event.headers["Content-Type"] || "";
    if (contentType.includes("application/x-www-form-urlencoded")) {
      data = Object.fromEntries(new URLSearchParams(event.body));
    } else {
      data = JSON.parse(event.body || "{}");
    }
  } catch {
    return json(400, { error: "Invalid request body" }, origin);
  }

  console.log("[submit-contact] request", JSON.stringify(data));

  // Validate and trim all fields.
  const values = {};
  const missing = [];
  for (const def of FIELD_DEFS) {
    const raw = data[def.key];
    const value = typeof raw === "string" ? raw.trim() : "";
    if (def.required && !value) {
      missing.push(def.label);
    }
    values[def.key] = value;
  }

  if (missing.length) {
    return json(400, { error: "Missing required fields", fields: missing }, origin);
  }

  if (!isEmail(values.workEmail)) {
    return json(400, { error: "Invalid email address" }, origin);
  }

  const { firstname, lastname } = splitName(values.fullName);

  const properties = {
    firstname,
    lastname,
    company: values.company,
    email: values.workEmail,
    jobtitle: values.role,
    value_chain_position: values.valueChain,
    top_operational_workflow: values.topWorkflow,
  };

  try {
    const res = await fetch(HUBSPOT_CONTACTS_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ properties }),
    });

    if (res.ok) {
      const created = await res.json();
      console.log("[submit-contact] hubspot create ok", res.status, JSON.stringify(created));
      return json(200, { ok: true, contactId: created.id }, origin);
    }

    const errBody = await res.json().catch(() => ({}));
    console.log("[submit-contact] hubspot create failed", res.status, JSON.stringify(errBody));

    // A contact with this email already exists -> update it instead.
    if (res.status === 409) {
      const existingId = errBody.message && errBody.message.match(/\d+/)?.[0];
      if (existingId) {
        const updateRes = await fetch(`${HUBSPOT_CONTACTS_URL}/${existingId}`, {
          method: "PATCH",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ properties }),
        });
        if (updateRes.ok) {
          return json(200, { ok: true, contactId: existingId, updated: true }, origin);
        }
        const updateErr = await updateRes.json().catch(() => ({}));
        console.error("HubSpot update failed", updateRes.status, updateErr);
        return json(502, { error: "Failed to update contact" }, origin);
      }
    }

    console.error("HubSpot create failed", res.status, errBody);
    return json(502, { error: "Failed to create contact in HubSpot" }, origin);
  } catch (err) {
    console.error("Unexpected error calling HubSpot", err);
    return json(500, { error: "Unexpected server error" }, origin);
  }
};
