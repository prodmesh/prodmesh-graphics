import { expect, test } from 'vitest'
import { thumbnailKey } from './thumbnail'
import type { Item, ItemDestination } from './types'
const item: Item = {id:'i',take_id:null,label:'Example',template_id:'t',template_rev:'old',data:{name:'A',title:'B'},destination:{},updated_at:0}
const destination: ItemDestination = {node_id:null,output:'room',layer:'main',template_rev:'screen-rev',mode:'auto',blank:false}
test('content preview identity follows the pinned treatment, values and blank intent',()=>{
 expect(thumbnailKey(item)).not.toBe(thumbnailKey({...item,template_rev:'new'}))
 expect(thumbnailKey(item)).not.toBe(thumbnailKey({...item,data:{...item.data,name:'Changed'}}))
 expect(thumbnailKey(item,destination)).not.toBe(thumbnailKey(item,{...destination,blank:true}))
 expect(thumbnailKey(item,destination)).toBe(thumbnailKey({...item,template_rev:'other'},destination))
 expect(thumbnailKey(item)).toBe(thumbnailKey({...item,data:{title:'B',name:'A'}}))
})
