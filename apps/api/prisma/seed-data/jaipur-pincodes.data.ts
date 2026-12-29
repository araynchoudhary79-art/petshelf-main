export interface SeedCity {
  id: string;
  name: string;
  state: string;
  slug: string;
  isActive: boolean;
}

export interface SeedServiceablePincode {
  pincode: string;
  cityId: string;
  citySlug: string;
  zoneName: string;
  isActive: boolean;
  codEnabled: boolean;
}

export const JAIPUR_CITY: SeedCity = {
  id: "10000000-0000-4000-8000-000000000001",
  name: "Jaipur",
  state: "Rajasthan",
  slug: "jaipur",
  isActive: true,
};

export const JAIPUR_SERVICEABLE_PINCODES: readonly SeedServiceablePincode[] = [
  { pincode: "302001", cityId: JAIPUR_CITY.id, citySlug: "jaipur", zoneName: "MI Road / C-Scheme", isActive: true, codEnabled: true },
  { pincode: "302002", cityId: JAIPUR_CITY.id, citySlug: "jaipur", zoneName: "Old City / Amer Road", isActive: true, codEnabled: true },
  { pincode: "302003", cityId: JAIPUR_CITY.id, citySlug: "jaipur", zoneName: "Johari Bazar / Badi Chaupar", isActive: true, codEnabled: true },
  { pincode: "302004", cityId: JAIPUR_CITY.id, citySlug: "jaipur", zoneName: "Raja Park / Adarsh Nagar", isActive: true, codEnabled: true },
  { pincode: "302005", cityId: JAIPUR_CITY.id, citySlug: "jaipur", zoneName: "Bajaj Nagar / Gandhi Nagar", isActive: true, codEnabled: true },
  { pincode: "302006", cityId: JAIPUR_CITY.id, citySlug: "jaipur", zoneName: "Civil Lines / Jacob Road", isActive: true, codEnabled: true },
  { pincode: "302011", cityId: JAIPUR_CITY.id, citySlug: "jaipur", zoneName: "Bani Park", isActive: true, codEnabled: true },
  { pincode: "302012", cityId: JAIPUR_CITY.id, citySlug: "jaipur", zoneName: "Jhotwara", isActive: true, codEnabled: true },
  { pincode: "302013", cityId: JAIPUR_CITY.id, citySlug: "jaipur", zoneName: "Vishwakarma Industrial Area (VKIA)", isActive: true, codEnabled: false },
  { pincode: "302015", cityId: JAIPUR_CITY.id, citySlug: "jaipur", zoneName: "Tonk Road / Lalkothi", isActive: true, codEnabled: true },
  { pincode: "302016", cityId: JAIPUR_CITY.id, citySlug: "jaipur", zoneName: "Shastri Nagar / Bani Park Ext", isActive: true, codEnabled: true },
  { pincode: "302017", cityId: JAIPUR_CITY.id, citySlug: "jaipur", zoneName: "Malviya Nagar / Jagatpura", isActive: true, codEnabled: true },
  { pincode: "302018", cityId: JAIPUR_CITY.id, citySlug: "jaipur", zoneName: "Durgapura / Tonk Phatak", isActive: true, codEnabled: true },
  { pincode: "302019", cityId: JAIPUR_CITY.id, citySlug: "jaipur", zoneName: "Shyam Nagar / Sodala", isActive: true, codEnabled: true },
  { pincode: "302020", cityId: JAIPUR_CITY.id, citySlug: "jaipur", zoneName: "Mansarovar", isActive: true, codEnabled: true },
  { pincode: "302021", cityId: JAIPUR_CITY.id, citySlug: "jaipur", zoneName: "Vaishali Nagar / Chitrakoot", isActive: true, codEnabled: true },
  { pincode: "302022", cityId: JAIPUR_CITY.id, citySlug: "jaipur", zoneName: "Sitapura Industrial Area", isActive: true, codEnabled: false },
  { pincode: "302023", cityId: JAIPUR_CITY.id, citySlug: "jaipur", zoneName: "Murlipura / Sikar Road", isActive: true, codEnabled: true },
  { pincode: "302024", cityId: JAIPUR_CITY.id, citySlug: "jaipur", zoneName: "Ajmer Road / Bhankrota", isActive: true, codEnabled: true },
  { pincode: "302026", cityId: JAIPUR_CITY.id, citySlug: "jaipur", zoneName: "Bhankrota / Mahapura", isActive: true, codEnabled: true },
  { pincode: "302027", cityId: JAIPUR_CITY.id, citySlug: "jaipur", zoneName: "Goner Road / Agra Road", isActive: true, codEnabled: false },
  { pincode: "302028", cityId: JAIPUR_CITY.id, citySlug: "jaipur", zoneName: "Amer", isActive: true, codEnabled: true },
  { pincode: "302029", cityId: JAIPUR_CITY.id, citySlug: "jaipur", zoneName: "Sanganer", isActive: true, codEnabled: true },
  { pincode: "302031", cityId: JAIPUR_CITY.id, citySlug: "jaipur", zoneName: "Jamdoli / Kanota", isActive: true, codEnabled: false },
  { pincode: "302033", cityId: JAIPUR_CITY.id, citySlug: "jaipur", zoneName: "Pratap Nagar", isActive: true, codEnabled: true },
  { pincode: "302039", cityId: JAIPUR_CITY.id, citySlug: "jaipur", zoneName: "Vidyadhar Nagar", isActive: true, codEnabled: true },
];
