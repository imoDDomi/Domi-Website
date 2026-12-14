# Publication checklist for polohub.de

Check these items at first publication and whenever the infrastructure changes. The static files alone cannot establish compliance at the proxy, mailbox or physical address.

## Identity and content

- Confirm the full provider name, monitored email account, contractual scope of the address service and exact c/o notation in both legal pages. Verify that effective legal service is possible at the stated address. A forwarding address alone may be insufficient.
- Assess which provider obligations apply under [Section 5 DDG](https://www.gesetze-im-internet.de/ddg/__5.html) and Section 18 MStV. Check whether a second rapid, direct contact channel, business, professional or editorial details are needed. Reassess if offering paid services or publishing editorial content.
- The portfolio and notices are in English. Assess whether the intended audience also needs a German notice under the transparency requirement in Article 12 GDPR. Review accessibility obligations if the site starts offering consumer services.
- Review every employer reference, project summary and asset for publication rights, confidentiality and personal data. Avoid client screenshots, paths, identifiers and proprietary designs. Review [asset credits](CREDITS.md).

## Hosting, mail and third parties

- Match the [privacy notice](../content/datenschutz.html) to the live request path, IP forwarding, cache rules, log fields, backups and rotation on **both** Nginx services. Verify actual deletion. The stated linuxserver/nginx defaults allow around 14–15 weeks of logs, potentially longer for infrequent rotations. Document why each field and retention period is necessary. Consider shorter retention, omitting query strings and minimizing IP logging. Revise the notice if settings change.
- Check Cloudflare proxy, security challenges, cookies, log retention and Email Routing. Disable optional Web Analytics, injected scripts, Rocket Loader and email address obfuscation for this site. Check the final HTML and response headers after proxying. A strict content policy can affect injected features and challenge pages.
- Confirm the role of each provider (Cloudflare, personal Gmail, postal address service), actual transfer mechanisms and retention. Document legitimate interests, appropriate processing agreements under Article 28 where required and safeguards under Articles 44–49. Verify certifications for the specific recipient and service before relying on an adequacy decision. Obtain and retain applicable contract documents. Check the suitability of the personal mailbox for professional correspondence.
- Define how to handle data subject requests, deletion, complaints and incidents. Recheck the contact and supervisory authority links. Review the [GDPR](https://eur-lex.europa.eu/eli/reg/2016/679/oj) and [Section 25 TDDDG](https://www.gesetze-im-internet.de/ttdsg/__25.html) with qualified advice where needed.

## Browser checks

Use a fresh browser profile on the deployed domain. Inspect requests, cache headers, response cookies and device storage before and after interacting. The site code uses no analytics, cookies or persistent preference storage. External links are user-initiated. Cloudflare can still process the visit and may issue security cookies. Document why any device access is strictly necessary. Disable optional storage and tracking unless a valid consent flow is in place before activation, with an equally accessible way to refuse or withdraw.

Confirm that TLS, proxy and Nginx settings preserve the security headers and the privacy notice remains reachable by keyboard, without scripts and at mobile widths. Revisit these checks before adding embeds, forms, analytics or additional services.
