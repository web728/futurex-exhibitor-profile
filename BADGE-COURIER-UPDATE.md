# Badge allocation, admin badge entry and courier information

## Badge entitlement
Open Admin → Exhibitors → company → Exhibitor Badges. Set the total allowed and save. For example, 2 existing entitlement plus 3 extra means entering 5. A deadline-locked form can be reopened using the existing Reopen Form controls. This changes only the entitlement, not existing badge names or stall dimensions.

## Admin badge entry
On the same page enter names manually, or select an Excel .xlsx file (under 900 KB), preview, select the matching company, and add the rows. Use columns A Company, B Full Name, C Designation (an optional header is supported). Existing names are retained and identical name/designation pairs are not appended twice. Review the current draft and all names, enter the admin edit reason, and Save as Admin Edit. Repeat for each matching exhibitor. If the entitlement is insufficient, raise it first. The Excel file is not bundled with the code and no production data was changed.

## Courier
Super Admin → Settings → Service Partners → Courier / Porter Address. Update contact, address and instructions, verify/publish, then save. Legacy settings show the supplied courier entry until saved; intentional removal is respected thereafter. Exhibitors see the published entry alongside other service partners. The separate dashboard card is removed.

No environment variable or database migration is required.

## Verification
Lint, TypeScript, 162 unit tests and Next production build passed. The supplied workbook parsed into two groups, with 1 and 3 badges. Database integration tests could not start because the local MongoMemoryServer exited with SIGABRT; run the integration test on a machine with a working MongoDB test environment before production rollout.
