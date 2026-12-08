# Ready-Mix Concrete Dispatch App — Product Specification

## 1. Purpose

Build a practical ready-mix concrete (RMC) operations app that records production batches, issues delivery challans, tracks deliveries, and prints documents that follow the supplied business examples.

The supplied PDFs represent two related but different documents:

- [Delivery challan example](./challanexample.pdf): a portrait delivery/dispatch document.
- [Batch report example](./example%20of%20batch%20report.pdf): a wide production report with planned and actual batch quantities.

The app must support both. A delivery challan alone does not capture the production detail shown in the batch report.

The Dummy Delivery page reuses both print layouts for sample data. Dummy challan and batch print actions must not create, update, issue, or delete saved records.

## 2. What the examples show

### Delivery challan

The sample is a one-page portrait form with the RMC supplier's branding and signature areas. It contains:

**Company and document identity**
- Supplier logo, name, office address, and plant address
- Document title: Delivery Challan
- Challan number and date
- Customer, site, and department/work name or work code

**Concrete specification**
- Concrete grade / mix, including pump designation where applicable
- Slump at plant and target slump at site
- Cement type and grade
- Minimum cement content
- Maximum aggregate size
- Maximum water-cement ratio
- Site temperature
- Design initial setting time

**Supply and vehicle**
- Total ordered quantity
- Quantity in this batch/load
- Cumulative quantity supplied
- Vehicle number and driver
- Loading time and plant/site milestone times, including plant exit, site arrival, site exit, plant return, and pour time

**Site additions and sign-off**
- Admixture type and name
- Extra water/admixture added by the purchaser and by the supplier
- Pour location and remarks
- Receiver and authorized signatures

Some labels and populated values in the scan are small. Before finalizing the print template, confirm the exact wording of any ambiguous field against the original form.

### Batch report

The sample is a one-page wide report. It connects a customer/project, recipe, truck, and production start to material-by-material batch readings. It contains:

- Supplier/company name
- Customer, recipe name, project, and destination
- Recipe intensity, docket number, truck, and telephone fields
- Batch start date and time
- Ingredient/silo columns; visible examples include sand and aggregate sizes
- Recipe and Target rows followed by 12 batch-reading rows and a Total / Act. / Tar. summary
- Moisture and water-absorption-related readings/corrections
- Summary rows for actual totals and water/cement-related values, including an error/variance value

The small report scan does not make every ingredient heading, sub-column abbreviation, unit, or calculation formula reliably readable. Those must be verified before implementing calculations or presenting them as authoritative.

## 3. Product scope

### A. Setup and master data

Provide a way for authorized staff to maintain:

- Supplier/company details, logo, office address, and plant address
- Plants and their document settings
- Customers, projects/sites, departments, and work codes
- Concrete recipes/grades and their mix specifications
- Ingredients/materials and their units, silo names, and recipe targets
- Vehicles and drivers

The app should use these records in entry forms and printed documents rather than requiring users to retype the same details for every load.

### B. Production batch recording

For each production run, capture:

- Unique batch/docket reference
- Plant, customer, project/site, recipe, and destination
- Start date/time and truck/vehicle
- Planned/set quantity for each recipe ingredient
- Actual quantity recorded for each batch
- Batch sequence number
- Moisture and water-absorption readings/corrections where applicable
- Actual water/cement totals and variance values once formulas and units are confirmed

Support multiple batch rows in a production report. Do not assume the sample's eight rows is a permanent maximum.

### C. Delivery challan and dispatch

Issue a challan linked to the relevant customer/site and production batch. Record the concrete specification, quantities, vehicle/driver, load, site additions, remarks, and delivery milestone times described in Section 2.

The system should:

- Generate a unique challan number using a business-approved numbering rule
- Track ordered, current-load, and cumulative supplied quantities
- Keep the challan linked to its batch/docket and vehicle
- Allow dispatch staff to record milestone times and delivery status
- Preserve issued challans; corrections should be traceable rather than silently overwriting the original record

### D. Printing and document output

Provide print/PDF output for both reference documents:

1. **Delivery challan:** portrait, branded, signature-ready, and laid out to match the supplied form.
2. **Batch report:** wide/landscape, with recipe/dispatch identity, material set-versus-actual readings, batch rows, and validated totals.

Printouts should be legible on paper, avoid clipped columns, include units, and use the same identifiers as the saved records. Printing should work without requiring users to print the dashboard.

### E. Dispatch dashboard and history

Provide:

- A homepage card showing today's issued challan count and total dispatched quantity, using the plant-local challan date
- Loads by status
- Search by challan, customer/site, vehicle, recipe, or docket
- Date, challan, customer, and site filters
- Challan/batch history, including a way to open and reprint an existing document
- Clear empty, validation, and save-error states

## 4. Core workflow

1. Select the plant, customer/site, recipe, and order/project.
2. Record a batch run and its set/actual material readings.
3. Assign the production run to a vehicle and create the linked delivery challan.
4. Confirm the current load quantity and cumulative supplied quantity.
5. Record plant departure, site arrival, site exit, plant return, and pour time as the operation progresses.
6. Print or reprint the challan and batch report using the saved data.
7. Retain the completed records for search and reporting.

Suggested delivery states are **Draft**, **Loading**, **Dispatched**, **At site**, **Delivered**, and **Cancelled**. Confirm the statuses and who may change them before implementation.

## 5. Data and validation requirements

- Store each batch, challan, customer/site, recipe, vehicle, and plant as linked records.
- Store timestamps consistently and display them in the plant's local time zone.
- Store quantities with explicit units and sensible decimal precision.
- Validate required customer/site, recipe, vehicle, quantity, and date/time fields.
- Cumulative supplied quantity must be calculated from the order's prior loads; define whether over-order dispatch is blocked or requires an authorized override.
- Preserve the issued-document snapshot (including the values and company details printed at issue time) so later master-data changes do not silently alter historical challans.
- Do not calculate moisture corrections, water/cement ratios, or variance figures until the plant confirms the source formula, units, rounding, and treatment of water/admixture additions.
- Provide durable shared storage and backups for operational use. Browser-only local storage is suitable for a prototype, not for concurrent plant/dispatch use.

## 6. Current implementation compared with the examples

The app is an Express/EJS web application with MongoDB persistence. The homepage in [views/home.ejs](./views/home.ejs) links to **Issue challan**, **Preview challans**, **Excel Data**, and **Mix Design**, and provides a **Save to** menu that opens a separate page to review or create Grade, Mix, and Vehicle values. Saved Grades use their own MongoDB collection, may have a pouring type or None, have no driver, and are unique by the combination of Grade name and pouring type; they can be edited or deleted independently of challan history. Historical grades remain available through challan suggestions. Saved Mix designs use a separate collection and store Party, Address, local date/time, a Mix name, standard batch size, and material quantities; Mixes do not have a driver. The Mix Design page supports filtering by Mix, Party, Address, or date, editing and deleting designs, and saving a selected design as new. **Select Mix** opens a filterable popup of saved designs in the batch report; choosing one fills the recipe name, standard batch size, and per-m³ Recipe values, then recalculates Targets while leaving actual readings and challan details unchanged. Earlier recipe names remain available as batch suggestions. Vehicles use their own MongoDB collection, retain multiple associated drivers, and use the latest saved challan driver as the default. The Save Vehicle page supports adding, editing, and deleting associated drivers, editing vehicle numbers, and deleting vehicles without changing historical challans. Existing vehicle values from saved options, challans, monthly registers, and workbook archives are migrated into the collection, and the migration marker prevents removed master records from being re-seeded. Vehicle-specific driver suggestions use the saved vehicle associations. New Grades and Vehicles are offered in challan suggestions; new Mix values are offered as batch recipe suggestions. The challan editor is rendered from [views/index.ejs](./views/index.ejs); the Excel register is rendered from [views/excel-data.ejs](./views/excel-data.ejs); saved challan history is rendered from [views/history.ejs](./views/history.ejs).

### Implemented challan and history features

- The challan editor accepts manual dispatch, concrete, vehicle/driver, quantity, addition, timing, work/order, and remarks fields. Required fields are customer, date, site, challan number, grade, vehicle, driver, plant-exit time, ordered quantity, and load quantity; other fields are optional. Quantities use m³ to two decimal places. New challans default to the current date in the plant's India timezone.
- Editable text inputs and Remarks offer case-insensitive prefix suggestions from previously saved Draft and Issued challans, so newly saved values become available for later challans. Vehicle selection fills its latest saved driver and suggests other drivers associated with that vehicle; saving a challan remembers the current vehicle-driver association. Date, time, quantity, and automatically generated challan-number fields retain their existing controls. Customer, Site, Grade, and Method of Pouring also use workbook suggestions; Grade searches for the typed text anywhere in the value and returns all matches (without the 10-item cap). Other saved-challan suggestions prioritize recently used values; suggestions are fetched after a 300 ms debounce. The order reference is optional; when present, the app calculates cumulative quantity from earlier issued loads. It rejects issued loads whose order reference conflicts with a prior customer/site or ordered total.
- **Save challan** stores or updates a Draft and syncs its row to the monthly sales register. Repeated saves update the matching challan-number row rather than adding another one. **Print** saves an unsaved Draft before opening the browser print dialog. **Issue & Print** saves and issues the challan, records an issued snapshot, locks the record, and then opens print; it does not itself add the sales-register row, so use **Save challan** when the row must appear in Excel Data.
- Draft and Issued are the only implemented statuses. Issued challans cannot be edited. The printed document is an A4 challan; Batch No, Actual Grade, and Actual Quantity are stored but omitted from the printed document. This is not yet a match for every field and signature area in the supplied PDF.
- The challan editor includes a batch report section below the challan. Each saved batch report is linked one-to-one with its challan and stores plant/batcher and recipe details, 12 actual batch-reading rows per material, totals, and four moisture/component correction rows. Challan number, customer, site, driver, quantities, truck, date, and recipe name are prefilled from the open challan. Batch Size is auto-filled from the configured exact production-quantity lookup when available; unmatched quantities remain manually editable. Selecting a saved Mix uses the lookup size when the production quantity is mapped, otherwise its standard batch size. Target values are generated as Recipe per m³ × positive Batch Size whenever the recipe or batch size changes, and are recalculated server-side when saving. Batch Size accepts up to four decimal places; material readings and generated targets retain up to three. Saving or printing requires a positive batch size and a value for every material's Recipe field (enter `0` for unused materials). **Generate Recipe from Target** can also back-calculate Recipe per m³ as target divided by batch size; blank targets stay blank and must be completed (or explicitly set to `0`) before preparation. Positive results below supported precision are rejected rather than silently rounded to zero. Moisture/absorption corrections are not applied because validated absorption settings and correction rules are not configured; new/blank correction readings default to `0.0`, while saved readings are preserved. The PDF body follows `batchbody1.png`: 12 unlabeled batch rows, a separate Total / Act. / Tar. summary, and four correction rows. A live A4 landscape batch preview appears beside the batch form, includes the Schwing logo on the left, and follows edits as they are entered. The preview can search by Batch No and navigate saved batch reports without changing the open form; **Current** restores the live form preview. Save/reopen and A4 landscape print/PDF are supported.
- Clicking **New challan** suggests the number after the last populated numeric challan entry in the latest monthly Excel Data register, ignoring blank placeholder rows; seven-digit numbers keep their zero padding. If the register has no usable number, the app falls back to the latest saved challan, then `ML06920` (after the configured/sample `ML06919`). MongoDB enforces uniqueness; concurrent unsaved forms can still receive the same suggestion.
- Over-order issuance requires `CHALLAN_OVERRIDE_TOKEN`, approver name, and reason. The approver details and printed data/company snapshot are retained on the issued record. The key is shared configuration, not user/role authentication. Same-order issue requests are serialized within one Node.js process; multi-instance deployments need database-level quantity reservations.
- The editor has Previous/Next navigation by creation time, a New challan action that retains current form values, and an exact challan-number lookup in the preview panel. The separate **Preview challans** history page filters by challan number, customer, site, and date range; users can open a record to review or reprint it. The red Delete action permanently deletes a saved record, including an issued one, after confirmation. It deletes the challan record only; it does not automatically remove a previously synced monthly register row.

### Implemented Excel Data features

- On the first Excel Data request, the app imports missing supported registers from `SALES 2026-2027.xlsx` into MongoDB. Monthly sheets remain separate; the supported archive sheets are `GO-12` and `LOAN-2026`. GO-12 total rows and loan calculated cell values are retained. Other support tabs are intentionally not imported.
- The register selector offers each monthly sheet, **All monthly sales**, GO-12, and Loan. Month and inclusive from/to date filters, visible-record text search, and Excel-style per-column filters are available. Each column filter supports value search, multi-select, Apply/Clear, and showing additional values. These filters combine with the text search and clear when switching registers. Column boundaries can be dragged or keyboard-resized; widths persist while paging and filtering during the current page session. The grid loads 100 rows at a time; paging, search, and column filters run through the server, and a column's available filter values are fetched on demand.
- Monthly sales already includes **Total Qty**. GO-12 and Loan now also include **Total Qty**, calculated as the running sum of Challan Qty within each calendar month; it resets on a new month. GO-12 summary rows leave this calculated field blank. Existing extra source columns and values are retained. The original source workbook is unchanged; the app-generated export contains the added archive columns.
- Monthly sales rows are editable and can be added from the page. Edits save to MongoDB; changing a challan quantity recalculates later cumulative totals for that month. Archive registers are read-only. Unsaved or failed edits are surfaced and block register navigation, import, and export until resolved.
- The Excel Data grid supports selecting individual cells, clicking a row number to select the entire row, Shift-clicking for ranges, and Ctrl/Cmd-clicking to add or remove cells or rows. Green, Red, Yellow, or White fill colors preview on the selection; click **Save** beside the color picker to persist them in MongoDB. Unsaved color previews remain visible and block navigation until saved. Saved colors reappear when the register is reopened, follow monthly rows when challan saves insert or move rows, and are retained in workbook exports and imports.
- Right-click any register cell to add, edit, or delete its comment. Comments are saved to MongoDB, shown on later visits with a cell-corner marker, follow monthly rows when challans insert or move rows, and are retained when supported workbooks are imported or exported.
- **Export All Excel** downloads all saved monthly and archive registers in one `.xlsx` workbook, regardless of the current selection or filters. **Import Excel** accepts a workbook with supported register layouts, validates it before writing, and asks for confirmation. Both actions show an animated loading indicator and status while the transfer is in progress. Data is replaced for supported registers present in the uploaded file; registers omitted from that file remain unchanged. Uploads are limited to 25 MB. This transfers register data, not the separate challan history collection.
- A saved challan's sales-register row is placed in its date's month, creating that monthly register when needed. It follows the source workbook's padded batch/challan numbering, quantity and cumulative-total format; register time uses loading time when available, otherwise plant-exit time. The challan form provides the method-of-pouring and Bhai/coordinator values used by the matching Excel columns.

### Setup and current limitations

For local setup, copy `.env.example` to `.env`, set `MONGODB_URI`, and run `npm start`. Run automated tests with `npm test`. Configure a long random `CHALLAN_OVERRIDE_TOKEN` if over-order approvals are needed. `.env` is ignored by git and must not be committed. The current app stores operational records in MongoDB; it does not use browser-local storage.

The current implementation is an initial dispatch and register workflow, not yet a production implementation of the supplied forms. It does not yet include:

- The full supplier branding, layout, specification fields, and signature areas from the challan PDF
- A verified batch-report calculation engine; recipe totals, moisture readings, and component corrections are captured as entered, without derived calculations
- Master data for plants, customers, sites, recipes, ingredients, vehicles, and orders
- User/role authentication, per-user approval identity, audit history, or backup
- Plant-specific order records; order references and ordered quantities are entered manually on each challan
- A complete dispatch milestone workflow or controlled correction/cancellation process

The RMC-specific fields, calculations, master data, access control, and operational procedures listed as requirements elsewhere in this document remain future work until they are explicitly implemented and verified.

## 7. Acceptance criteria

The first production-ready release is complete when:

1. Staff can create and retrieve plants, customers/sites, recipes, ingredients, vehicles, and orders.
2. A production run can store multiple numbered batches with set and actual ingredient readings.
3. A challan can be issued from a production run and stores the required customer, mix, supply, vehicle, timing, additions, and sign-off data.
4. The system calculates cumulative supplied quantity correctly across loads for an order.
5. Users can update delivery milestones and find historical records by date, challan, customer/site, vehicle, or docket.
6. The printed challan is legible, portrait, signature-ready, and checked against the supplied challan example.
7. The printed batch report is legible, wide/landscape, and checked against the supplied batch-report example.
8. Ingredient calculations match plant-approved test examples, including agreed rounding and units.
9. Records are shared between authorized users and remain available after browser/device changes.
10. Validation, save failures, and unauthorized changes are visible to the user and do not produce a false success state.

## 8. Confirmed and outstanding decisions

The first challan slice uses these user-confirmed choices:

1. **Master data:** Use manual challan entries first; master-data CRUD is deferred.
2. **Challan numbering:** The New challan button fetches the next number by incrementing the numeric suffix of the latest saved challan; MongoDB enforces uniqueness.
3. **Quantity:** Use m³ to two decimal places. Over-order loads require an approval key, approver name, and reason.
4. **Initial status flow:** Draft → Issued. Other milestones are deferred.
5. **Database configuration:** Configure MongoDB through `MONGODB_URI`; do not commit credentials.

Still to confirm before expanding the workflow:

1. **Batching data source:** Manual readings, file import, or integration with an existing batching system.
2. **Recipe calculations:** Ingredient names, moisture/water-absorption corrections, water/cement and variance formulas, rounding rules, and validation tolerances.
3. **Authorization:** User accounts, roles, and how approver identity is authenticated; the current shared approval key is not role-based access control.
4. **Access and deployment:** Plant/user count, internet availability, offline operation, and mobile/tablet requirements.
5. **Document identity:** Exact wording for unclear scanned labels and whether batch reports need PDF download as well as print.
6. **Signatures:** Printed handwritten signatures or captured/electronic signatures.

## 9. Recommended implementation order

1. Confirm the decisions in Section 8 and transcribe the reference forms at readable resolution.
2. Expand the database with master data and authenticated user/role access.
3. Implement batch entry and validate calculations against plant-approved examples.
4. Implement linked challan issuance, quantity reconciliation, and delivery milestones.
5. Match and test both print templates against the supplied PDFs.
6. Add roles, backups, audit history, and deployment appropriate to the plant workflow.
