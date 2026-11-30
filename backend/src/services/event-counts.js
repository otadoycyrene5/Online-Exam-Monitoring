export const windowChangeTypes=Object.freeze(['Window resize','Window maximized','Window restored','Window minimized']);
// Saved history includes system events that do not count as student activity.
export const monitoringEventTypes=Object.freeze(['Joined','Form launched','Submission reported','Timer expired','Tab switch','Examination tab returned','Focus loss','Focus restored',...windowChangeTypes,'Fullscreen exit','Examination tab closure','Examination tab closed','Examination tab navigation','Connection interrupted','Connection restored','Monitoring interruption','Monitoring start','Monitoring stop','Form loaded']);
export const activityEventTypes=Object.freeze(['Tab switch','Focus loss',...windowChangeTypes,'Examination tab closure','Examination tab closed','Examination tab navigation','Connection interrupted','Monitoring interruption']);
export const isActivityEvent=event=>activityEventTypes.includes(event.type)&&!(event.type==='Examination tab navigation'&&event.phase==='initialization');
export const activityEventSQL=(alias='monitoring_events')=>{
 const prefix=alias+'.';
 return prefix+"type IN ("+activityEventTypes.map(type=>"'"+type+"'").join(',')+") AND ("+prefix+"type<>'Examination tab navigation' OR (COALESCE(JSON_UNQUOTE(JSON_EXTRACT("+prefix+"metadata,'$.phase')),'')<>'initialization' AND EXISTS(SELECT 1 FROM monitoring_events initial_form WHERE initial_form.attempt_id="+prefix+"attempt_id AND initial_form.type='Form loaded' AND initial_form.at<"+prefix+"at)))";
};
