  import type { RoadmapPhase } from '../types/lifeAndJobRadar.ts';
  const titles = [
   ['Digital Skills','Dandeettii Dijitaalaa'],['Agriculture','Qonna'],['Small Business','Daldala Xixiqqaa'],
   ['Graphic Design','Dizaayinii'],['Web Development','Misooma Weebii'],['Mobile Apps','Appii Bilbilaa'],
   ['Digital Marketing','Gabaa Dijitaalaa'],['Accounting','Herrega'],['Customer Service','Tajaajila Maamilaa'],
   ['Data Skills','Dandeettii Daataa'],['Teaching','Barsiisummaa'],['Craft & Repair','Ogummaa Suphaa'],
   ['Food Processing','Qopheessa Nyaataa'],['Tourism','Turizimii'],['Logistics','Loojistiksii'],['Entrepreneurship','Kalaqa Daldalaa']
  ] as const;
  export const SKILL_TO_INCOME_TRACKS = titles.map(([title,titleOm],i)=>({
   id:'skill-track-'+(i+1),title,titleOm,category:i<5?'Digital':i<10?'Business':'Practical',
   lessons:[{id:'lesson-1',title:'Bu’uura fi qophii',level:'beginner',exercise:'Kaayyoo fi meeshaalee barbaachisan tarreessi.'},{id:'lesson-2',title:'Shaakala hojii',level:'beginner',exercise:'Hojiin shaakalaa xiqqaa tokko raawwadhu.'}]
  }));
  export const ONE_PERSON_BUSINESS_STARTER_STEPS = [
   'Rakkoo maamilaa tokko adda baasi.','Dandeettii fi fedhii kee tarreessi.','Maamiltoota jalqabaa qoradhu.',
   'Tajaajila ykn oomisha salphaa filadhu.','Baajata jalqabaa shallagi.','Gatii fi baasii adda baasi.',
   'Maqaa daldalaa filadhu.','Karoora gabaabaa qopheessi.','Mala kaffaltii seera qabeessa qopheessi.',
   'Yaalii maamilaa jalqabaa godhi.','Bu’aa fi yaada maamilaa irratti fooyyessi.'
  ];
  export function buildDefault90DayPlan(goal:string, skill:string): RoadmapPhase[] {
   const focus=skill||'dandeettii haaraa';
   return [
    {dayRange:'Guyyaa 1–15',title:'Qophii',focus:'Kaayyoo fi fedhii kee adda baasi: '+goal,completed:false,tasks:['Kaayyoo barreessi','Qabeenya jiru tarreessi']},
    {dayRange:'Guyyaa 16–30',title:'Barachuu',focus:focus+' bu’uura isaa baradhu.',completed:false,tasks:['Barnoota jalqabi','Shaakala raawwadhu']},
    {dayRange:'Guyyaa 31–45',title:'Shaakala',focus:'Pirojektii xiqqaa ijaari.',completed:false,tasks:['Fakkeenya hojii qopheessi']},
    {dayRange:'Guyyaa 46–60',title:'Qorannoo Gabaa',focus:'Maamiltoota fi fedhii isaanii qoradhu.',completed:false,tasks:['Yaada walitti qabi']},
    {dayRange:'Guyyaa 61–75',title:'Hojiitti Hiikuu',focus:'Tajaajila ykn oomisha jalqabaa qopheessi.',completed:false,tasks:['Yaalii jalqabi']},
    {dayRange:'Guyyaa 76–90',title:'Madaallii',focus:'Bu’aa madaali; karoora itti aanu qopheessi.',completed:false,tasks:['Bu’aa galmeessi','Karoora fooyyessi']}
   ];
  }
