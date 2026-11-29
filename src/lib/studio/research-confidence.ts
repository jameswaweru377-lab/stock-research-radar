import type {CompanyResearch} from './types';
export function evidenceConfidence(company:CompanyResearch):'limited'|'moderate'|'unassessed'{
 if(company.status!=='researched'||company.score===null||!company.methodology)return 'unassessed';
 if(company.peerValuation?.basis!=='industry'||company.methodology.confidence==='limited')return 'limited';
 return 'moderate';
}
