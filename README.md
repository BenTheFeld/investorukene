# Yrko

Yrko is a Norwegian-language website concept for apprentices and employers. It helps young people discover apprenticeship businesses, filter by county and vocational programme, save favorites, and learn how to contact a workplace. Employers can start a profile to present their workplace.

## Run it

Open `index.html` in a modern browser. The page uses plain HTML, CSS, and JavaScript; no build step is required. Internet access is needed to request public business data from Utdanning.no and to load the optional Google Fonts. If the API is unavailable, the page shows a useful error state instead of presenting invented workplaces as genuine listings.

## Public business data

The site requests Utdanning.no's Finn lærebedrift endpoint using the approved-business category:

```text
GET https://api.utdanning.no/finnlarebedrift/bedrift?sporring_type=bedrifter_godkjente&page=1&itemsPerPage=500
```

The `bedrifter_godkjente` category returned 24,220 approved businesses on 1 December 2026 (49 pages at 500 records per page). The site loads one page at a time, and sends county, text, and trade-code filters to the API. The **Har ledige læreplasser** filter adds `ledig_stilling=true`; a live request returned 43 approved businesses with reported openings. Workplace profiles can also declare that they have open places, and that self-reported status participates in the same filter. Approval and a reported vacancy are separate: an approved business may have no current vacancy. Imported records are labeled **Godkjent lærebedrift**; workplaces that create a profile here are labeled **Egen profil**. Vacancy listings can expire, so follow the application link and confirm details before applying. API fields and availability may change because Utdanning.no describes this as an internal, unversioned API. See the [API documentation](https://api.utdanning.no/) and [Utdanning.no's Find an apprenticeship business service](https://utdanning.no/finnlarebedrift).

The county picker covers the current 15 counties: Oslo, Rogaland, Møre og Romsdal, Nordland, Østfold, Akershus, Buskerud, Innlandet, Vestfold, Telemark, Agder, Vestland, Trøndelag, Troms, and Finnmark. The vocational programme picker includes all 15 programmes supplied in the project brief. At startup the site reads Utdanning.no's `fagvelger` tree and maps each programme to its active apprenticeship trade codes. A selected programme is matched to listing `programomradekode6` values (with trade-title matching when a posting has no code). In the current taxonomy, 10 of the 15 supplied programmes have active apprenticeship trade codes; the others correctly show an explanatory no-match message. The subject and county filters combine with the text search.

## Prototype limits

This is a front-end demonstration, not a production recruitment service. Account records, the current demo session, favorites, employer profiles, chat conversations, messages, and application metadata are stored in the current browser's `localStorage`. Chat can be tried by creating both an apprentice account and an employer account/profile in the same browser, then switching accounts; it is not shared with another device and has no notifications or remote delivery. The account form does not verify email addresses. Passwords are stored as plain text in local browser storage, so use only throwaway test credentials. The PDF picker checks that a file is a PDF and smaller than 8 MB, but the selected file is **not uploaded**; submitting stores only its name and metadata locally. These controls are visibly described as prototype behavior in the interface.

Do not use real personal information, passwords, CVs, or contact details with this demo.

## Production database and services

To make the requested accounts, chat, applications, and employer profiles work for real users, add a trusted server and database. Do not connect a browser directly to a database with privileged credentials. A production implementation should include:

- Email verification and secure sign-in (managed authentication or server-side password hashing and sessions).
- A relational database such as PostgreSQL, with tables for `users`, `workplace_profiles`, `favorites`, `conversations`, `messages`, and `applications`.
- Private object storage for CV PDFs, with file type/size validation, malware scanning, access controls, and expiring download links.
- Authorization so apprentices can manage their own profile, favorites, and applications; workplace accounts can edit only their own profile and view applications addressed to them.
- Server-side API proxy/caching for Utdanning.no, pagination, logging, and a documented mapping from programme labels to official apprenticeship trade codes.
- A process for employers to verify ownership before a community profile is marked as an active employer profile.

One possible stack is Supabase (Postgres, Auth, and private Storage) with Row Level Security policies, or a small Node server with PostgreSQL and private file storage. The current static site can be hosted as-is for a visual demonstration; real multi-user capabilities require that backend work.

## Files

- `index.html` — page structure, filters, listing cards, and dialogs.
- `style.css` — responsive visual design.
- `script.js` — Utdanning.no request, filtering, favorites, and local prototype interactions.
