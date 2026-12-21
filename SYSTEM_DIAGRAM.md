# High-Level System Diagram

This diagram shows the current app design. The site is hosted on Azure Storage
at https://feedingforwardvaweb.z20.web.core.windows.net/. This repo does not
contain an Azure deployment workflow, so pushing here does not update the site.

```mermaid
flowchart TD
    Repo["GitHub repository<br/>Website source files"]
    Hosting["Azure Storage static website<br/>Website hosting"]
    Browser["Visitor's browser<br/>Website and registration form"]
    Donations["LaunchGood<br/>External donation page"]

    subgraph Google["Google - separately deployed backend"]
        Script["Google Apps Script web app<br/>Validate details, reject duplicates,<br/>enforce five-person capacity under a lock"]
        Sheet[("Private Google Sheet<br/>Volunteer registrations")]
    end

    Repo -.->|"Files uploaded separately"| Hosting
    Hosting -->|"Serve HTML, CSS, JavaScript and images over HTTPS"| Browser
    Browser -->|"GET: availability / POST: registration"| Script
    Script -->|"JSON: counts, success or error"| Browser
    Script <-->|"Read counts / save registration<br/>using owner's Google permissions"| Sheet
    Browser -->|"Donation link"| Donations
```

## Key Points

- Azure serves static website files. The browser calls Google Apps Script
  directly; Azure does not process registrations.
- Google Apps Script runs using the deploying Google account's authorized
  spreadsheet access. No Google API key is stored in the website.
- A successful registration saves the name, email, food role, session, and
  Eastern Time timestamp. Public availability responses contain counts, not
  volunteer details.
- Registration is direct: there is no email-code step or bot protection.
- Apps Script must be deployed separately through Google. Publishing its source
  file to Azure does not run it.
- Donations go to LaunchGood rather than through this app's backend.
- Third-party fonts, icons, animations, and externally hosted images are omitted
  from this high-level view.

See [registration setup](./GOOGLE_SHEETS_SETUP.md) for Google deployment details.
