

const sections = [
  {
    title: "1. Acceptance of Terms",
    paragraphs: [
      "By accessing or using Oaktrack, you agree to these Terms of Service.",
    ],
  },
  {
    title: "2. About Oaktrack",
    paragraphs: [
      "Oaktrack is an independent Roblox group points-tracking platform. It provides tools for recording points, monitoring progression and viewing statistics.",
      "Oaktrack is not affiliated with or endorsed by Roblox Corporation.",
    ],
  },
  {
    title: "3. Account Access",
    paragraphs: [
      "Users may authenticate using Roblox OAuth. You are responsible for maintaining the security of your account.",
    ],
  },
  {
    title: "4. Acceptable Use",
    paragraphs: [
      "Users must not exploit, disrupt or interfere with Oaktrack, access accounts without permission or misuse platform functionality.",
    ],
  },
  {
    title: "5. Points and Progression",
    paragraphs: [
      "Points, estimated promotion times and statistics are provided for informational and administrative purposes. Oaktrack does not guarantee promotions or rank changes.",
    ],
  },
  {
    title: "6. Availability",
    paragraphs: [
      "We may modify, suspend or discontinue features when necessary. Uninterrupted availability is not guaranteed.",
    ],
  },
  {
    title: "7. Account Suspension",
    paragraphs: [
      "Access may be restricted where users violate these terms or threaten platform security.",
    ],
  },
  {
    title: "8. Intellectual Property",
    paragraphs: [
      "Oaktrack's original branding, software and design belong to their respective owners. Roblox trademarks and assets belong to Roblox Corporation.",
    ],
  },
  {
    title: "9. Liability",
    paragraphs: [
      "Nothing in these terms excludes or limits liability where doing so would be unlawful.",
    ],
  },
  {
    title: "10. Changes and Contact",
    paragraphs: [
      "These terms may be updated periodically. For questions, contact the Oaktrack operator through the website.",
    ],
  },
];


export default function TermsPage() {
  return (
    <main className="!min-h-screen !bg-white !px-6 !py-16">
      <div className="!mx-auto !max-w-3xl">


        <header className="!mb-10 !text-left">
          <h1 className="!mb-3 !text-3xl !font-bold !text-gray-900">
            Terms of Service
          </h1>
          <p className="!text-sm !text-gray-500">
            Last updated: 3 December 2026
          </p>
        </header>


        <div className="!border-t !border-gray-200">
          {sections.map((section) => (
            <div
              key={section.title}
              className="!border-b !border-gray-200 !py-7 !text-left"
            >
              <h2 className="!mb-4 !text-lg !font-semibold !text-gray-900">
                {section.title}
              </h2>


              <div className="!space-y-3">
                {section.paragraphs.map((paragraph, index) => (
                  <p
                    key={index}
                    className="!m-0 !text-left !text-sm !leading-7 !text-gray-600"
                  >
                    {paragraph}
                  </p>
                ))}
              </div>
            </div>
          ))}
        </div>


        <footer className="!mt-8 !text-left !text-xs !text-gray-400">
          Oaktrack
        </footer>


      </div>
    </main>
  );
}

