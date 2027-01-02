# Security and missing-files recovery resend update

Base: futurex-file-recovery-reupload-complete-source.zip.

- Updated nodemailer to 11.4.1, js-yaml v4 to 4.4.1, glob v14 dependency to 15.0.21, minimatch v11 to 11.0.33 and @isaacs/nonrecursive-glob-match to 1.1.15. The last two versions also satisfy the patched glob and minimatch dependency requirements. Regenerated package-lock.json with npm. Existing legacy versions outside the flagged ranges were not forcibly upgraded.
- In the Missing Files Recovery admin page, a fresh explicit send uses a new request UUID. Same-request retries are idempotent; an identical already pending or processing reminder is not duplicated, and the outbox is kicked again. Sent/failed reminders can be sent again immediately if the selected exhibitor still has matching missing files. Previously queued date-based keys remain readable. The provider status is still only updated by the normal outbox delivery path.
- No new environment variables or schema migrations. No live email was sent.
- After extracting the patch over the above base, stop any running development server and run npm ci --include=dev, npm audit, npm run lint -- --max-warnings=0, npm run typecheck, npm run test:unit, npm run build. Ensure both package.json and package-lock.json are committed together before deployment. Rescan on Hostinger after the new deployment. Do not use npm audit fix --force.
- Test a single affected exhibitor and inspect Communications > Delivery Log > Missing files recovery before sending a bulk reminder. A message marked pending is queued, not accepted by SMTP yet.
