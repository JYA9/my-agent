const action=require('./action.js');
module.exports=(req,res)=>{req.query={...req.query,op:'recommend'};return action(req,res)};
