import {training} from './state';
export const useSesiKasKonteks=()=>({sessionId:'synthetic-session',activeSession:{id:'synthetic-session'},needsAssistedContext:false,isTraining:training,trainingStatus:'ACTIVE',loading:false,error:''});
