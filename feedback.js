const crypto=require('crypto');
const FEEDBACK_RATINGS={loved:'Loved it!',okay:'Okay',improve:'Needs improvement'};
class FeedbackError extends Error{constructor(message,status=400){super(message);this.status=status}}
function ensureFeedbackToken(order){if(/^[a-f0-9]{64}$/.test(order.feedbackToken||''))return false;order.feedbackToken=crypto.randomBytes(32).toString('hex');return true}
function feedbackUrl(order,siteUrl=process.env.SITE_URL||'https://bake-n-bliss.up.railway.app'){
 if(!/^[a-f0-9]{64}$/.test(order.feedbackToken||''))return null;
 const site=new URL(siteUrl);
 if((site.protocol!=='https:'&&!(site.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(site.hostname)))||site.username||site.password||site.pathname!=='/'||site.search||site.hash)throw new Error('SITE_URL must be the HTTPS origin of the café website.');
 return site.origin+'/feedback/'+order.feedbackToken;
}
function submitFeedback(order,body,now=Date.now()){
 if(!['ready','delivered'].includes(order.status))throw new FeedbackError('Feedback is available once your order is ready.',409);
 if(!body||typeof body!=='object'||Array.isArray(body)||!Object.hasOwn(FEEDBACK_RATINGS,body.rating))throw new FeedbackError('Choose how your experience was.');
 if(body.comment!==undefined&&typeof body.comment!=='string')throw new FeedbackError('Please enter a text comment.');
 const comment=(body.comment||'').trim();if(comment.length>500)throw new FeedbackError('Please keep your comment to 500 characters.');
 if(order.feedback){if(order.feedback.rating===body.rating&&order.feedback.comment===comment)return order.feedback;throw new FeedbackError('Feedback has already been recorded for this order. Thank you!',409)}
 return {rating:body.rating,comment,submittedAt:now};
}
module.exports={FEEDBACK_RATINGS,FeedbackError,ensureFeedbackToken,feedbackUrl,submitFeedback};
