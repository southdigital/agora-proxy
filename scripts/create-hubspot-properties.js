// One-time setup: creates the two custom contact properties the form needs.
// Standard properties (email, firstname, lastname, company, jobtitle) already
// exist in every HubSpot account, so only the open-ended questions need creating.
//
// Usage:
//   HUBSPOT_PRIVATE_APP_TOKEN=pat-xxxx node scripts/create-hubspot-properties.js
//
// Safe to run more than once: existing properties are skipped.

const TOKEN = process.env.HUBSPOT_PRIVATE_APP_TOKEN;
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

async function main() {
  if (!TOKEN) {
    console.error("Set HUBSPOT_PRIVATE_APP_TOKEN before running.");
    process.exit(1);
  }

  for (const prop of CUSTOM_PROPERTIES) {
    const res = await fetch(PROPERTIES_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${TOKEN}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(prop),
    });

    if (res.ok) {
      console.log(`✓ Created property "${prop.name}"`);
      continue;
    }

    const err = await res.json().catch(() => ({}));
    if (res.status === 409 || (err.message || "").includes("already exists")) {
      console.log(`• Property "${prop.name}" already exists — skipping`);
      continue;
    }

    console.error(`✗ Failed to create "${prop.name}":`, res.status, err.message || err);
    process.exit(1);
  }

  console.log("Done.");
}

main();
