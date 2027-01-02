
import assert from "node:assert/strict";
import test from "node:test";
import { databaseVisaProvider } from "./database-provider";

const sampleInput = {
  passportCountry: "TZ",
  destinationCountry: "KE",
  purpose: "tourism" as const,
  arrivalDate: "2027-03-15",
  passportType: "ordinary" as const,
};

function jsonResponse(data: unknown[]): Response {
  return new Response(JSON.stringify(data), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

async function getUncertainAssessment(
  status: "stale" | "conflicted",
  conflictFlag: boolean
) {
  const originalUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const originalKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const originalFetch = globalThis.fetch;

  try {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://mock-supabase.invalid";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "test-anon-key";

    globalThis.fetch = async (resource) => {
      const requestUrl =
        resource instanceof Request
          ? resource.url
          : resource instanceof URL
            ? resource.href
            : resource;

      const url = new URL(requestUrl);

      if (url.pathname.endsWith("/countries")) {
        const country = url.searchParams.get("iso2");

        if (country === "eq.TZ") {
          return jsonResponse([{ id: "origin-id" }]);
        }

        if (country === "eq.KE") {
          return jsonResponse([{ id: "destination-id" }]);
        }
      }

      if (url.pathname.endsWith("/public_visa_assessments")) {
        return jsonResponse([{
          id: "rule-id",
          assessment_status: status,
          entry_pathway: "unknown",
          eligibility_conditions: [],
          maximum_stay_days: null,
          effective_from: "2027-01-01",
          effective_until: null,
          source_checked_at: "2026-12-01T00:00:00Z",
          application_url: null,
          verified_fee_amount: null,
          verified_fee_currency: null,
          processing_information: null,
          conflict_flag: conflictFlag,
        }]);
      }

      throw new Error(`Unexpected test request: ${url.pathname}`);
    };

    return await databaseVisaProvider.check(sampleInput);
  } finally {
    globalThis.fetch = originalFetch;

    if (originalUrl === undefined) {
      delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    } else {
      process.env.NEXT_PUBLIC_SUPABASE_URL = originalUrl;
    }

    if (originalKey === undefined) {
      delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    } else {
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = originalKey;
    }
  }
}

test("database provider rejects missing Supabase configuration", async () => {
  const originalUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const originalKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  try {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    await assert.rejects(
      () => databaseVisaProvider.check(sampleInput),
      /Supabase public project configuration is required/
    );
  } finally {
    if (originalUrl === undefined) {
      delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    } else {
      process.env.NEXT_PUBLIC_SUPABASE_URL = originalUrl;
    }

    if (originalKey === undefined) {
      delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    } else {
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = originalKey;
    }
  }
});

test("database provider returns unverified when a country is not found", async () => {
  const originalUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const originalKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const originalFetch = globalThis.fetch;

  try {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://mock-supabase.invalid";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "test-anon-key";

    globalThis.fetch = async () => jsonResponse([]);

    const result = await databaseVisaProvider.check(sampleInput);

    assert.equal(result.provider, "database");
    assert.equal(result.isMock, false);
    assert.equal(result.assessmentStatus, "unverified");
    assert.equal(result.entryPathway, "unknown");
    assert.equal(result.confirmationRequired, true);
    assert.deepEqual(result.sources, []);
  } finally {
    globalThis.fetch = originalFetch;

    if (originalUrl === undefined) {
      delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    } else {
      process.env.NEXT_PUBLIC_SUPABASE_URL = originalUrl;
    }

    if (originalKey === undefined) {
      delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    } else {
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = originalKey;
    }
  }
});

test("database provider returns a published assessment and its sources", async () => {
  const originalUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const originalKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const originalFetch = globalThis.fetch;

  const requestedPaths: string[] = [];

  try {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://mock-supabase.invalid";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "test-anon-key";

    globalThis.fetch = async (resource) => {
      const requestUrl =
        resource instanceof Request
          ? resource.url
          : resource instanceof URL
            ? resource.href
            : resource;

      const url = new URL(requestUrl);
      requestedPaths.push(url.pathname);

      if (url.pathname.endsWith("/countries")) {
        const country = url.searchParams.get("iso2");

        if (country === "eq.TZ") {
          return jsonResponse([{ id: "origin-id" }]);
        }

        if (country === "eq.KE") {
          return jsonResponse([{ id: "destination-id" }]);
        }
      }

      if (url.pathname.endsWith("/public_visa_assessments")) {
        return jsonResponse([{
          id: "rule-id",
          assessment_status: "verified",
          entry_pathway: "visa_free",
          eligibility_conditions: ["Valid ordinary passport"],
          maximum_stay_days: 90,
          effective_from: "2027-01-01",
          effective_until: null,
          source_checked_at: "2026-12-01T00:00:00Z",
          application_url: null,
          verified_fee_amount: null,
          verified_fee_currency: null,
          processing_information: "No advance visa application required.",
          conflict_flag: false,
        }]);
      }

      if (url.pathname.endsWith("/visa_rule_sources")) {
        return jsonResponse([{ data_source_id: "source-id" }]);
      }

      if (url.pathname.endsWith("/visa_requirements")) {
        return jsonResponse([{
          requirement_category: "passport",
          description: "A valid ordinary passport is required.",
          is_mandatory: true,
        }]);
      }

      if (url.pathname.endsWith("/data_sources")) {
        return jsonResponse([{
          source_name: "Kenya Immigration",
          source_url: "https://immigration.go.ke/",
          source_type: "official",
        }]);
      }

      throw new Error(`Unexpected test request: ${url.pathname}`);
    };

    const result = await databaseVisaProvider.check(sampleInput);

    assert.equal(result.provider, "database");
    assert.equal(result.isMock, false);
    assert.equal(result.assessmentStatus, "verified");
    assert.equal(result.entryPathway, "visa_free");
    assert.equal(result.maximumStayDays, 90);
    assert.deepEqual(result.eligibilityConditions, [
      "Valid ordinary passport",
    ]);
    assert.equal(result.requirements.length, 1);
    assert.equal(
      result.requirements[0].description,
      "A valid ordinary passport is required."
    );
    assert.equal(result.sources.length, 1);
    assert.equal(result.sources[0].name, "Kenya Immigration");
    assert.equal(result.sources[0].sourceType, "official");
    assert.equal(result.dataFreshness, "current");
    assert.equal(result.confirmationRequired, false);
    assert.equal(requestedPaths.length, 6);
  } finally {
    globalThis.fetch = originalFetch;

    if (originalUrl === undefined) {
      delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    } else {
      process.env.NEXT_PUBLIC_SUPABASE_URL = originalUrl;
    }

    if (originalKey === undefined) {
      delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    } else {
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = originalKey;
    }
  }
});

test("database provider does not present stale assessments as verified", async () => {
  const result = await getUncertainAssessment("stale", false);

  assert.equal(result.provider, "database");
  assert.equal(result.assessmentStatus, "unverified");
  assert.equal(result.entryPathway, "unknown");
  assert.equal(result.dataFreshness, "stale");
  assert.equal(result.confirmationRequired, true);
  assert.deepEqual(result.requirements, []);
  assert.deepEqual(result.sources, []);
});

test("database provider does not present conflicted assessments as verified", async () => {
  const result = await getUncertainAssessment("conflicted", true);

  assert.equal(result.provider, "database");
  assert.equal(result.assessmentStatus, "conflicted");
  assert.equal(result.entryPathway, "unknown");
  assert.equal(result.dataFreshness, "unknown");
  assert.equal(result.confirmationRequired, true);
  assert.deepEqual(result.requirements, []);
  assert.deepEqual(result.sources, []);
});
