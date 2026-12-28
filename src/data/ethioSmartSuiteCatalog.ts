  import type { SmartSuiteCatalogEntry, SmartSuiteToolId } from '../types/ethioSmartSuite.ts';
  export const SMART_SUITE_CATEGORIES = [
   {id:'ai-voice',label:'AI & Voice',labelOm:'AI fi Sagalee'},
   {id:'identity-trust',label:'Identity & Trust',labelOm:'Eenyummaa fi Amanamummaa'},
   {id:'life-services',label:'Life Services',labelOm:'Tajaajila Jireenyaa'},
   {id:'economy-jobs',label:'Economy & Jobs',labelOm:'Dinagdee fi Hojii'},
   {id:'cities-climate',label:'Cities & Climate',labelOm:'Magaalaa fi Qilleensa'},
   {id:'offline-access',label:'Offline Access',labelOm:'Tajaajila Offline'}
  ] as const;
  const rows: Array<[SmartSuiteToolId,string,string,string,string,string]> = [
   ['ai-super-agent','AI Super Agent','Gargaaraa AI waliigalaa','AI, qorannoo fi gorsa','ai-voice','ai-assistant'],
   ['voice-universal','Universal Voice','Sagalee Afaanota hedduu','Ajaja sagaleetiin tajaajila filadhu','ai-voice','smart-call-x'],
   ['digital-life-wallet','Digital Life Wallet','Boorsaa jireenyaa dijitaalaa','Ragaalee dhuunfaa qindeessi','identity-trust','national-id'],
   ['digital-twin','Digital Twin','Fakkaattii dijitaalaa','Xiinxala sirnaa','ai-voice','app-analyzer'],
   ['predictive-intelligence','Predictive Intelligence','Tilmaama odeeffannoo','Ragaa irratti hundaa’uun tilmaami','ai-voice','analytics'],
   ['one-click-life','One Click Life','Tajaajila jireenyaa','Gaaffii tajaajilaa qindeessi','life-services','national-services'],
   ['uems-global-learning','UEMS Global Learning','Barnoota addunyaa','Barnoota UEMS','life-services','e-learning'],
   ['health-connect','Health Connect','Walitti hidhamiinsa fayyaa','Tajaajila fayyaa','life-services','smart-health-hub'],
   ['farmer-ai','Farmer AI','Gargaaraa qonnaa AI','Odeeffannoo qonnaa','economy-jobs','agriculture'],
   ['business-launchpad','Business Launchpad','Jalqaba daldalaa','Karoora daldalaa','economy-jobs','xbusiness'],
   ['job-match-ai','Job Match AI','Walitti firoomsa hojii','Carraa hojii','economy-jobs','ethio-job-radar'],
   ['mobility','Smart Mobility','Geejjiba ammayyaa','Karoora geejjibaa','cities-climate','global-mobility-x'],
   ['document-ai','Document AI','Ragaa AI','Ragaa dijitaalaa','identity-trust','smart-documents'],
   ['trust-esign','Trust eSign','Mallattoo dijitaalaa','Mallattoo hayyamame','identity-trust','certificates'],
   ['citizen-voice','Citizen Voice','Sagalee lammilee','Yaada lammilee','life-services','national-services'],
   ['offline-first','Offline First','Hojii interneetii malee','Daataa yeroo muraasa kuusi','offline-access','settings'],
   ['smart-queue','Smart Queue','Tartiiba tajaajilaa','Tarree tajaajilaa','life-services','national-services'],
   ['tour-ai','Tour AI','Gargaaraa turizimii','Odeeffannoo daawwannaa','cities-climate','tourism-culture-hub'],
   ['supply-chain','Supply Chain','Sansalata dhiyeessii','Hordoffii oomishaa','economy-jobs','xbusiness'],
   ['climate-disaster','Climate & Disaster','Qilleensa fi balaa','Qophii balaa','cities-climate','safety-radar-v135'],
   ['access-for-all','Access for All','Tajaajila nama hundaaf','Deeggarsa qaqqabummaa','offline-access','support-center'],
   ['open-data','Open Data','Daataa banaa','Daataa fi xiinxala','ai-voice','analytics'],
   ['skills-passport','Skills Passport','Paaspoortii dandeettii','Ragaa ogummaa','economy-jobs','employment'],
   ['innovation-market','Innovation Market','Gabaa kalaqaa','Kalaqa dijitaalaa','economy-jobs','xbusiness'],
   ['life-command-center','Life Command Center','Wiirtuu ajaja jireenyaa','Hojii fi yaadachiisa','life-services','dashboard']
  ];
  export const ETHIO_SMART_SUITE_CATALOG: SmartSuiteCatalogEntry[] = rows.map(([id,name,titleOm,descriptionOm,category,targetModule],i)=>({
   number:i+1,id,name,titleOm,descriptionOm,category:category as SmartSuiteCatalogEntry['category'],
   matchingProfile:titleOm,status:id==='offline-first'?'offline_ready':'integration_required',
   targetModule:targetModule as SmartSuiteCatalogEntry['targetModule'],
   honestyNote:'Tajaajila alaa waliin walqabsiisuuf hayyama fi API mirkanaa’e barbaachisa.'
  }));
  export const findSmartSuiteTool = (id: SmartSuiteToolId) => ETHIO_SMART_SUITE_CATALOG.find((tool)=>tool.id===id);
