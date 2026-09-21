const fs = require('fs');

let content = fs.readFileSync('artifacts/web/src/pages/admin/AdminEventRegistrations.tsx', 'utf8');

// Add imports
content = content.replace(
  'import { AdminShell } from "@/components/layout/AdminShell";',
  'import { AdminShell } from "@/components/layout/AdminShell";\nimport { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";\nimport { EventReferralsTab } from "./EventReferralsTab";'
);

// Add activeTab state
content = content.replace(
  'const [loading, setLoading] = useState(true);',
  'const [activeTab, setActiveTab] = useState("registrations");\n  const [loading, setLoading] = useState(true);'
);

// Update Header to only show Export/Sync when on registrations tab
content = content.replace(
  '<div className="flex flex-wrap items-center gap-3">',
  `<div className="flex flex-wrap items-center gap-3">
            {activeTab === 'registrations' && (
              <>`
);

content = content.replace(
  '{syncing ? "Sincronizando..." : "Sincronizar com Brevo"}\n            </button>\n          </div>',
  '{syncing ? "Sincronizando..." : "Sincronizar com Brevo"}\n            </button>\n            </>\n            )}\n          </div>'
);

// Wrap KPIs and content in Tabs
content = content.replace(
  '{/* KPIs */}\n        <div className="p-4 md:p-8 space-y-6">',
  `{/* Content */}\n        <div className="p-4 md:p-8">\n          <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full space-y-6">\n            <TabsList className="grid w-full grid-cols-2 max-w-[400px] mb-6">\n              <TabsTrigger value="registrations">Inscrições</TabsTrigger>\n              <TabsTrigger value="referrals">Links de Indicação</TabsTrigger>\n            </TabsList>\n            \n            <TabsContent value="registrations" className="space-y-6">`
);

// Close TabsContent and Tabs at the end
content = content.replace(
  '{/* Footer status */}',
  '{/* Footer status */}' // dummy match
);

let lastDiv = content.lastIndexOf('</div>\n      </div>\n    </AdminShell>');
let part1 = content.slice(0, lastDiv);
let part2 = content.slice(lastDiv);

part1 += `
            </TabsContent>
            
            <TabsContent value="referrals" className="space-y-6">
              <EventReferralsTab eventSlug={EVENT_SLUG} />
            </TabsContent>
          </Tabs>
`;

fs.writeFileSync('artifacts/web/src/pages/admin/AdminEventRegistrations.tsx', part1 + part2);
console.log("Updated AdminEventRegistrations.tsx");
