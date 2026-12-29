// Made-up accounts and an example profile for "Load an example". Every
// company here is invented. Any likeness to a real company is accidental.
// Data only: no DOM and no network. The same rows are in sample-accounts.csv.
// The outcome column (Won, Lost, Open or blank) is invented too, so the
// backtest has something to show. It is not evidence that the profile works.
(function (root) {
  "use strict";

  var LINES = [
    "company,industry,employees,country,annual revenue band,tech used,last funding year,outcome",
    "Quillfeather Health,Healthcare,120,United Kingdom,$10M to $50M,Microsoft Dynamics; Teams,2026,Lost",
    "Marrowbrook Cloud,Software,480,Canada,$50M to $100M,Salesforce; Marketo,2021,Won",
    "Tindlewick Apps,Software,210,Brazil,$10M to $50M,None listed,2017,Lost",
    "Oxbow Lantern Data Systems,Software,12,Netherlands,Under $1M,,2021,Lost",
    "Pemberquist Academy,Education,,Canada,$1M to $10M,Microsoft Dynamics; Teams,2022,Lost",
    "Saltmarsh Haulage,Logistics,260,United States,$10M to $50M,Salesforce; Marketo,2018,Lost",
    "Fennimore Capital Tech,Fintech,150,France,$10M to $50M,Zoho CRM,2025,Lost",
    "Copperkettle Billing,Fintech,260,United States,$10M to $50M,Spreadsheets only,,Lost",
    "Wobblestone Software,Software,340,United Kingdom,$10M to $50M,Pipedrive,2026,Open",
    "Juniper Gable Learning,Education,420,,$50M to $100M,Salesforce; Outreach,2025,Won",
    "Hazelmoth Apps,Software,480,United States,$50M to $100M,Salesforce; Outreach,2018,Won",
    "Brackenridge Data Systems,Software,120,Netherlands,$10M to $50M,Microsoft Dynamics; Teams,2017,Lost",
    "Thistledown Pay,Fintech,35,United Kingdom,,Zoho CRM,2018,Lost",
    "Glimmerfax Learning,Education,85,United States,$1M to $10M,HubSpot; Segment; Slack,2026,Lost",
    "Puddlejump Apps,Software,35,United States,$1M to $10M,Zoho CRM,2020,Lost",
    "Nettlecombe Data Systems,Software,,India,$10M to $50M,Salesforce; Slack,2021,Won",
    "Starlingcroft Software,Software,480,United States,$50M to $100M,Salesforce; Marketo,2017,Won",
    "Mossgiel Ledger,Fintech,420,India,$50M to $100M,Microsoft Dynamics; Teams,2021,Won",
    "Dapplegrey Tooling,Manufacturing,900,India,$50M to $100M,Salesforce; Snowflake; Slack,2024,Open",
    "Kestrelwood Data Systems,Software,190,Canada,$10M to $50M,Pipedrive,2019,Won",
    "Larkhollow Pay,Fintech,420,United States,$50M to $100M,None listed,,Won",
    "Pinwheel Foundry,Manufacturing,85,Canada,$1M to $10M,Salesforce; Marketo,2019,Lost",
    "Rumblebee Apps,Software,about 200,Brazil,$1M to $10M,,2023,",
    "Sorrelbank Data Systems,Software,260,United States,$10M to $50M,Salesforce; Marketo,2019,Won",
    "Tumbleweed Health,Healthcare,310,United Kingdom,$10M to $50M,Pipedrive,2018,Open",
    "Umberfield Ledger,Fintech,1500,Canada,Over $100M,HubSpot; Zoom,2020,Lost",
    "Velvetpine Market,Retail,,,$10M to $50M,HubSpot; Zoom,2023,Lost",
    "Whistlethorn Diagnostics,Healthcare,480,Brazil,$50M to $100M,Microsoft Dynamics; Teams,2020,Lost",
    "Yarrowgate Software,Software,60,United States,$1M to $10M,Salesforce; Slack,2024,Won",
    "Zephyrloom Outfitters,Retail,210,United States,$10M to $50M,Zoho CRM,2018,Lost",
    "Applecart Public Works,Government,260,France,$10M to $50M,HubSpot; Segment; Slack,2017,Lost",
    "Bramblehurst Township,Government,150,Netherlands,$10M to $50M,Zoho CRM,2026,",
    "Cinderpath Pay,Fintech,120,United States,$10M to $50M,None listed,2023,Lost",
    "Drumlin Clinics,Healthcare,25,United States,$1M to $10M,HubSpot; Segment; Slack,,Lost",
    "Emberglow Apps,Software,260,India,$10M to $50M,HubSpot; Segment; Slack,2017,Won",
    "Foxglove Data Systems,Software,25,Australia,,Spreadsheets only,2018,Lost",
    "Gossamer Studios,Media,1500,Germany,Over $100M,Spreadsheets only,2023,Open",
    "Harborlight Cloud,Software,,France,$10M to $50M,Salesforce; Slack,2025,Open",
    "Inkwell Public Works,Government,12,India,Under $1M,HubSpot; Shopify,2018,Lost",
    "Jackdaw Schools,Education,120,Australia,$10M to $50M,Salesforce; Outreach,2020,Lost",
    "Kettlebrook Studios,Media,260,United States,$10M to $50M,Salesforce; Slack,2020,Won",
    "Lanternfish Civic Services,Government,480,Germany,$50M to $100M,,2018,",
    "Mulberry Capital Tech,Fintech,25,United States,$1M to $10M,Salesforce; Snowflake; Slack,2026,Open",
    "Nightjar Robotics,Manufacturing,420,,$50M to $100M,HubSpot; Shopify,2017,Lost",
    "Otterbourne Software,Software,85,Brazil,$1M to $10M,HubSpot; Segment; Slack,2025,Lost",
    "Paperboat Press,Media,340,United Kingdom,$10M to $50M,HubSpot; Zoom,2020,Lost",
    "Quarrystone Tutors,Education,190,Netherlands,$10M to $50M,Salesforce; Marketo,,Open",
    "Ravenscar Billing,Fintech,75,Germany,$1M to $10M,None listed,2022,",
    "Snowberry Software,Software,,United States,$10M to $50M,Zoho CRM,2019,Lost",
    "Tanglewood Learning,Education,310,Canada,$10M to $50M,Spreadsheets only,2024,Won",
    "Underhill Logistics,Logistics,150,United States,$10M to $50M,Zoho CRM,2020,Lost",
    "Vinegate Cargo,Logistics,150,United States,$10M to $50M,Salesforce; Slack,2025,Won",
    "Willowmere Freight,Logistics,480,Germany,$50M to $100M,Zoho CRM,2024,Lost",
    "Xylograph Cloud,Software,85,United States,$1M to $10M,Salesforce; Outreach,2019,Won",
    "Yellowhammer Apps,Software,650,United Kingdom,$50M to $100M,Salesforce; Snowflake; Slack,2021,Won",
    "Zigzag Orchard Cargo,Logistics,85,United States,$1M to $10M,Zoho CRM,2024,Lost",
    "Amberwick Goods,Retail,120,United Kingdom,$10M to $50M,None listed,2022,Open",
    "Birchbark Ledger,Fintech,55,Germany,$1M to $10M,Salesforce; Outreach,2020,Lost",
    "Cloudberry Logistics,Logistics,120,Australia,,HubSpot; Zoom,2025,Lost",
    "Dovetail Township,Government,,United States,$1M to $10M,HubSpot; Zoom,,",
  ];

  // An example profile to replace with your own. The weights and cut-offs
  // are there to show how the tool works, not as advice.
  var ICP = {
    name: "Example: mid-size software and fintech",
    description:
      "We sell a sales operations product. Our best customers are software and fintech companies with 50 to 500 employees in the United States, Canada or the United Kingdom, that already run a CRM and raised money recently.",
    missing: "fail",
    mustMode: "notfit",
    cap: 39,
    tiers: { a: 80, b: 60, c: 40 },
    criteria: [
      { column: "industry", op: "oneof", role: "must", weight: 3, min: null, max: null, terms: ["Software", "Fintech"] },
      { column: "employees", op: "between", role: "score", weight: 3, min: 50, max: 500, terms: [] },
      { column: "country", op: "oneof", role: "score", weight: 2, min: null, max: null, terms: ["United States", "Canada", "United Kingdom"] },
      { column: "tech used", op: "contains", role: "score", weight: 2, min: null, max: null, terms: ["Salesforce", "HubSpot"] },
      { column: "last funding year", op: "between", role: "score", weight: 1, min: 2022, max: null, terms: [] },
      { column: "annual revenue band", op: "notblank", role: "score", weight: 1, min: null, max: null, terms: [] },
      { column: "tech used", op: "contains", role: "disqualify", weight: 0, min: null, max: null, terms: ["Spreadsheets only"] },
    ],
  };

  var api = { NAME: "sample-accounts.csv", TEXT: LINES.join("\n") + "\n", ICP: ICP };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.IcpScorerSample = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
