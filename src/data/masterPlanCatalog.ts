  import type { MasterCatalogSection } from '../types/masterEcosystem.ts';
  const defs = [
   ['Super App Platform','Waltajjii Appii Guddicha','super-app-platform','dashboard'],
   ['Government Services','Tajaajila Mootummaa','government-services','national-services'],
   ['Education & UEMS','Barnoota fi UEMS','education-uems','education-bridge'],
   ['Health System','Sirna Fayyaa','health-system','smart-health-hub'],
   ['Business & Finance','Daldala fi Faayinaansii','business-finance','finance'],
   ['Agriculture System','Sirna Qonnaa','agriculture-system','agriculture'],
   ['Transport System','Sirna Geejjibaa','transport-system','smart-transport-hub'],
   ['AI Intelligence','Beekumsa AI','ai-intelligence','ai-assistant'],
   ['Communication Hub','Wiirtuu Quunnamtii','communication-hub','smart-call-x'],
   ['Tourism & Culture','Turizimii fi Aadaa','tourism-culture','tourism-culture-hub'],
   ['Security & Governance','Nageenya fi Bulchiinsa','security-governance','master-governance'],
   ['Technology Infrastructure','Bu’uura Teeknooloojii','tech-infrastructure','devops-center'],
   ['Offline & Synchronization','Offline fi Walsimsiisa','offline-sync','settings'],
   ['National Integrations','Walitti Hidhamiinsa Biyyaalessaa','national-integrations','national-integrations'],
   ['Data & Analytics','Daataa fi Xiinxala','tech-infrastructure','analytics'],
   ['Jobs & Skills','Hojii fi Dandeettii','business-finance','employment'],
   ['Roadmap & Audit','Karoora fi Oditii','roadmap-rubric-audit','master-ecosystem']
  ] as const;
  export const MASTER_PLAN_CATALOG: MasterCatalogSection[] = defs.map(([title,titleOm,profileGroup,target],i)=>({
   sectionNumber:i+1, profileGroup:profileGroup as MasterCatalogSection['profileGroup'], title,titleOm,titleAm:titleOm,
   targetModule:target as MasterCatalogSection['targetModule'], priority:i<6?'critical':'core', description:title,
   items:[{id:'master-'+(i+1),sectionNumber:i+1,label:title,labelOm:titleOm,status:'integration_required',targetModule:target as MasterCatalogSection['targetModule'],note:'API dhaabbata hayyamame waliin walqabsiisuun barbaachisa.'}]
  }));
  export const TOTAL_MASTER_ITEMS = MASTER_PLAN_CATALOG.reduce((n,s)=>n+s.items.length,0);
