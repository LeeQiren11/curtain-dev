-- =====================================================================
-- 0018_chat_bot.sql  在线咨询的免费聊天机器人 + 知识库
--
-- 负责人 2026-12-03 新需求：免费聊天机器人，简单回复客户问答，加载窗帘行业知识、海运常识。
--   1. 知识库 = cms_items 新增 kind 'faq'（标题=问题，正文=答案，meta.keywords=关键词），后台可改。
--   2. chat_messages.sender 增加 'bot'；chat_conversations.bot_active 表示机器人是否还在接待。
--      访客要求人工、或机器人答不了时，转人工并停止机器人；客服一回复，机器人也停止。
--   3. 回答方式（代码里）：优先用 Cloudflare Workers AI 免费额度按知识库作答（每日上限），
--      不可用或超出上限时按关键词匹配知识库；都不行就转人工。
--
-- 回退：恢复两个 check 约束；alter table chat_conversations drop column bot_active;
--       恢复 0017 的 fn_chat_agent_send；delete from cms_items where kind = 'faq'。
-- =====================================================================

alter table cms_items drop constraint if exists cms_items_kind_check;
alter table cms_items add constraint cms_items_kind_check
  check (kind in ('banner', 'office', 'partner', 'exhibition', 'showroom', 'gallery', 'support', 'faq'));

alter table chat_messages drop constraint if exists chat_messages_sender_check;
alter table chat_messages add constraint chat_messages_sender_check
  check (sender in ('visitor', 'agent', 'system', 'bot'));

alter table chat_conversations add column if not exists bot_active boolean not null default true;

-- 客服回复后机器人不再自动回答
create or replace function public.fn_chat_agent_send(p_conversation_id uuid, p_body text, p_image_path text default null)
returns bigint
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  v_id bigint;
begin
  if uid is null then raise exception 'unauthenticated'; end if;
  if auth_role() is null or auth_role() not in ('cs', 'cs_lead', 'admin') then raise exception 'forbidden_role'; end if;
  if not fn_chat_visible(p_conversation_id) then raise exception 'conversation_not_found'; end if;
  if coalesce(btrim(p_body), '') = '' and p_image_path is null then raise exception 'message_empty'; end if;
  if p_image_path is not null and p_image_path not like p_conversation_id::text || '/%' then
    raise exception 'image_invalid';
  end if;

  insert into chat_messages (conversation_id, sender, agent_id, body, image_path)
  values (p_conversation_id, 'agent', uid, nullif(btrim(p_body), ''), p_image_path)
  returning id into v_id;

  update chat_conversations
     set last_message_at = now(), agent_read_at = now(), status = 'open',
         assigned_to = coalesce(assigned_to, uid), bot_active = false
   where id = p_conversation_id;
  return v_id;
end $$;
revoke all on function fn_chat_agent_send(uuid, text, text) from public, anon;
grant execute on function fn_chat_agent_send(uuid, text, text) to authenticated;

-- ---------------------------------------------------------------------
-- 知识库初始内容（中文 + 英文；机器人用 AI 时会按客户语言作答）。全部可在后台“机器人知识库”修改。
-- 交期、海运时效等为行业常见范围，实际以客服报价为准。
-- ---------------------------------------------------------------------
insert into cms_items (kind, sort, title, body, meta)
select 'faq', s, jsonb_build_object('zh', qz, 'en', qe), jsonb_build_object('zh', az, 'en', ae), jsonb_build_object('keywords', kw, 'topic', topic)
from (values
-- 窗帘面料
(10, 'curtain', '遮光布有哪几种？', 'What types of blackout fabric are there?',
 '常见三种：1）三层遮光（三明治织法，中间黑纱，手感柔软、可水洗，遮光率约 95%–100%）；2）涂层遮光（背面涂丙烯酸或硅胶涂层，遮光率可达 100%，隔热好）；3）复合/植绒遮光（两层面料复合，正面可做丝绒、提花等外观）。酒店客房通常选 100% 遮光的涂层或三层遮光。',
 'Three common types: 1) Triple-weave blackout (black yarn woven in the middle, soft hand, washable, about 95%–100% blackout); 2) Coated blackout (acrylic or silicone coating on the back, up to 100% blackout and good thermal insulation); 3) Laminated/flocked blackout (two layers bonded, so the face can be velvet or jacquard). Hotel guest rooms usually use 100% coated or triple-weave blackout.',
 '遮光,遮光布,遮光率,三层,涂层,植绒,复合,blackout,dimout,coated,triple,cản sáng,vải cản sáng,blackout gorden,kain blackout'),
(20, 'curtain', '遮光率怎么看？100% 遮光是什么意思？', 'How is blackout rate measured?',
 '遮光率是挡住光线的比例：100% 表示对着强光看不到透光，适合酒店客房和卧室；85%–99% 会有少量透光。验货时可用手机电筒贴住面料背面检查。注意：浅色面料要做到 100% 一般需要涂层或加里衬。',
 'Blackout rate is the share of light blocked. 100% means no light passes even against a strong lamp, which suits hotel rooms and bedrooms; 85%–99% lets a little light through. You can check by holding a phone torch against the back. Light colours usually need a coating or a lining to reach 100%.',
 '遮光率,100%,透光,light,blackout rate,percent,tỷ lệ cản sáng,persen blackout'),
(30, 'curtain', '酒店工程窗帘面料有什么要求？', 'What do hotel projects require from curtain fabric?',
 '酒店工程一般看：阻燃认证（按项目所在地标准）、遮光率、宽幅（280–320cm 便于无拼缝）、色牢度（日晒、摩擦 ≥4 级）、缩水率（≤2%）、耐磨（马丁代尔次数）以及大货色差稳定。下单前建议先确认样品与测试报告。',
 'Hotel projects usually check: flame-retardant certification (to the local standard), blackout rate, wide width (280–320 cm for seamless panels), colourfastness to light and rubbing (grade 4 or above), shrinkage (2% or less), abrasion (Martindale) and consistent shade across bulk. Confirm samples and test reports before ordering.',
 '酒店,工程,项目,要求,hotel,project,contract,hospitality,khách sạn,dự án,hotel proyek'),
(40, 'curtain', '阻燃标准有哪些？', 'Which flame-retardant standards apply?',
 '常见标准：美国 NFPA 701、英国 BS 5867、欧盟 EN 13773、中国 GB 8624 B1、船用 IMO。阻燃分两种：永久阻燃（纤维本身阻燃，水洗后仍有效）和后整理阻燃（涂整理剂，水洗后可能减弱）。东南亚酒店项目多数要求 NFPA 701 或 BS 5867，请以项目规范为准。',
 'Common standards: NFPA 701 (US), BS 5867 (UK), EN 13773 (EU), GB 8624 B1 (China) and IMO (marine). Inherently FR fabrics keep their rating after washing; treated FR fabrics may weaken after washing. Most Southeast Asian hotel projects ask for NFPA 701 or BS 5867 — follow the project specification.',
 '阻燃,防火,FR,NFPA,BS 5867,EN 13773,B1,IMO,flame,fire,chống cháy,tahan api'),
(50, 'curtain', '门幅有多宽？什么是定高面料？', 'What widths are available? What is railroaded fabric?',
 '窗帘面料常见门幅 140cm、280cm、300cm、320cm。宽幅（定高）面料把门幅当作窗帘高度使用，横向裁剪，整幅窗帘没有拼缝，酒店和大窗常用。窗高超过门幅时需要竖向拼接。',
 'Common widths are 140, 280, 300 and 320 cm. Wide (railroaded) fabric uses the width as the curtain drop and is cut horizontally, so the panel has no seams — popular for hotels and large windows. If the drop is higher than the width, panels need vertical joins.',
 '门幅,幅宽,宽幅,定高,拼缝,width,railroad,seamless,khổ vải,lebar kain'),
(60, 'curtain', '纱帘怎么选？', 'How do I choose sheer curtains?',
 '纱帘常见涤纶平纹纱、麻感纱、雪尼尔纱和刺绣纱。酒店常用“纱帘 + 遮光帘”双层：白天用纱帘保护隐私、柔化光线，晚上拉上遮光帘。麻感纱质感自然，涤纶纱易打理、不易皱。',
 'Sheers come as plain polyester voile, linen-look, chenille and embroidered. Hotels usually pair a sheer with a blackout curtain: the sheer gives daytime privacy and soft light, the blackout closes at night. Linen-look sheers feel natural; polyester voiles are easy care and crease resistant.',
 '纱帘,纱,窗纱,麻感,sheer,voile,linen,rèm voan,vải voan,gorden vitrase'),
(70, 'curtain', '丝绒和提花面料有什么特点？', 'What are velvet and jacquard fabrics like?',
 '丝绒：绒面饱满、垂感好、显高档，适合大堂、套房和宴会厅，可复合遮光层。提花：花型直接织出，立体感强、耐用、不易褪色。两者都较重，需要配承重好的轨道。',
 'Velvet has a rich pile and heavy drape — ideal for lobbies, suites and ballrooms, and can be laminated with blackout. Jacquard has the pattern woven in, giving depth, durability and good colour retention. Both are heavy, so use a sturdy track.',
 '丝绒,绒布,提花,velvet,jacquard,nhung,beludru'),
(80, 'curtain', '窗帘面料需要多少米？怎么计算用量？', 'How much fabric do I need?',
 '一般按褶皱倍数计算：成品宽度 = 窗宽（或轨道长）× 2–2.5 倍；用宽幅面料时，所需米数 ≈ 成品宽度 + 两侧折边约 20cm；用窄幅面料时按幅数 × (窗高 + 上下折边约 30cm) 计算。具体可以把窗户尺寸发给客服，我们帮您核算。',
 'Use a fullness ratio: finished width = window (or track) width × 2–2.5. With wide fabric, metres needed ≈ finished width + about 20 cm for side hems. With narrow fabric, multiply the number of widths by (drop + about 30 cm for hems). Send your window sizes to our team and we will calculate it for you.',
 '用量,多少米,计算,尺寸,褶皱,倍数,how much,metres,meters,calculate,fullness,tính vải,bao nhiêu mét,berapa meter'),
(90, 'curtain', '面料成分和克重怎么选？', 'Which composition and weight should I choose?',
 '工程窗帘以涤纶为主：耐用、抗皱、色牢度好、成本可控；需要永久阻燃时选阻燃涤纶。克重越高通常越厚重、垂感越好：纱帘约 60–120 g/m²，普通布帘 200–300 g/m²，遮光/丝绒 300–500 g/m²。',
 'Polyester dominates contract curtains: durable, crease resistant, good colourfastness and cost control; choose inherently FR polyester when permanent FR is required. Heavier fabric drapes better: sheers about 60–120 g/m², regular drapes 200–300 g/m², blackout/velvet 300–500 g/m².',
 '成分,克重,涤纶,polyester,gsm,weight,composition,thành phần,định lượng,komposisi,gramasi'),
(100, 'curtain', '窗帘怎么清洗保养？', 'How should curtains be cleaned?',
 '纱帘和三层遮光一般可 30℃ 以下轻柔水洗、不漂白、低温熨烫；涂层遮光、丝绒、提花建议干洗或专业清洗，避免涂层开裂。后整理阻燃面料水洗后可能需要重新处理。具体以面料洗标为准。',
 'Sheers and triple-weave blackout can usually be washed gently below 30°C, no bleach, cool iron. Coated blackout, velvet and jacquard are best dry cleaned to avoid coating cracks. Treated FR fabrics may need re-treatment after washing. Always follow the care label.',
 '清洗,洗涤,保养,干洗,wash,clean,care,giặt,bảo quản,cuci,perawatan'),
(110, 'curtain', '可以要样品或色卡吗？', 'Can I get samples or a colour card?',
 '可以。在产品页选择面料后联系客服申请样布或色卡，客服会确认样品费用、快递费和寄送时效。工程项目建议先确认样品颜色和测试报告再下大货。',
 'Yes. Pick the fabric on its product page and ask our team for a swatch or colour card; they will confirm any sample and courier cost and the delivery time. For projects, approve the sample colour and test reports before bulk.',
 '样品,样布,色卡,打样,sample,swatch,colour card,color card,mẫu,mẫu vải,sampel,contoh kain'),
-- 平台与订单
(200, 'order', '起订量是多少？', 'What is the minimum order quantity?',
 '不同面料起订量不同，产品页会显示每个规格的起订量。现货面料通常 1 卷或几十米起，定制颜色或花型一般需要更高起订量。拿不准可以告诉客服面料和数量，我们帮您确认。',
 'MOQ differs by fabric; each product page shows the MOQ per variant. Stock fabrics often start from one roll or a few dozen metres; custom colours or designs need higher quantities. Tell our team the fabric and quantity and we will confirm.',
 '起订量,最少,最小,MOQ,minimum,số lượng tối thiểu,minimal order'),
(210, 'order', '怎么下单？流程是什么？', 'How do I place an order?',
 '1）登录后把面料加入购物车并提交订单，系统生成订单号；2）客服审核订单（规格、数量、交期、运输）；3）审核通过后系统生成该订单专属的收款账户和付款备注码；4）付款并上传凭证，财务确认到账后安排生产；5）质检、打包、发货，外箱标签印有同一个订单号，可在“我的订单”跟踪。',
 '1) Log in, add fabrics to the cart and submit; you get an order number. 2) Our team reviews the order (spec, quantity, lead time, shipping). 3) Once approved, the system issues payment details with a reference code for that order. 4) Pay and upload the proof; production starts after finance confirms. 5) QC, packing and shipping — the carton label carries the same order number, trackable under My Orders.',
 '下单,订单,流程,购买,怎么买,order,buy,purchase,process,đặt hàng,cách mua,pesan,cara order'),
(220, 'order', '怎么付款？', 'How do I pay?',
 '客服审核订单后，系统会在订单页显示收款账户（XTransfer 等）和付款备注码。请按金额转账，并在备注里填写付款备注码，然后在订单页上传付款凭证，财务核实后订单生效。',
 'After our team approves the order, the order page shows the collection account (e.g. XTransfer) and a payment reference. Transfer the amount with the reference in the note, then upload the proof on the order page; the order goes ahead once finance verifies it.',
 '付款,支付,转账,汇款,收款,payment,pay,transfer,xtransfer,thanh toán,chuyển khoản,bayar,pembayaran,transfer'),
(230, 'order', '生产和交货要多久？', 'What is the lead time?',
 '一般参考：现货面料付款确认后约 3–7 天出货；定制颜色或花型生产约 15–25 天；再加上海运和清关时间。具体交期以客服审核订单时确认的为准。',
 'As a guide: stock fabrics ship about 3–7 days after payment is confirmed; custom colours or designs take about 15–25 days to produce; then add sea freight and customs time. The exact lead time is confirmed when our team reviews your order.',
 '交期,多久,生产,发货,出货,lead time,how long,delivery time,production,thời gian,bao lâu,berapa lama,waktu produksi'),
(240, 'order', '怎么查订单进度？', 'How do I track my order?',
 '登录后进入“我的订单”，可以看到付款、生产、质检、发货与物流进度。订单号会一直印在包装外箱标签上，直到您收到货。',
 'Log in and open My Orders to see payment, production, QC, shipping and logistics progress. The same order number is printed on the carton label until you receive the goods.',
 '进度,跟踪,物流,查订单,track,tracking,status,where is my order,theo dõi,tình trạng,lacak,status pesanan'),
-- 海运常识
(300, 'shipping', '整柜和拼柜有什么区别？', 'What is the difference between FCL and LCL?',
 '整柜（FCL）是一票货单独用一个集装箱（20GP 约 28 立方、40HQ 约 68 立方），适合大货，单位运费低。拼柜（LCL）是多家货物拼一个柜，按体积（立方米）计费，适合小批量。我们会在仓库把小单集中拼柜，降低运费。',
 'FCL (full container load) gives your goods a whole container (20GP about 28 m³, 40HQ about 68 m³) — best for large orders with the lowest unit cost. LCL (less than container load) shares a container and is charged by volume (m³) — best for smaller orders. We consolidate small orders at our warehouse to cut freight cost.',
 '整柜,拼柜,集装箱,FCL,LCL,container,20GP,40HQ,consolidation,nguyên container,hàng lẻ,kontainer,LCL'),
(310, 'shipping', '从中国海运到东南亚要多久？', 'How long is sea freight from China to Southeast Asia?',
 '港到港参考时效：越南（胡志明/海防）约 3–7 天；泰国（林查班/曼谷）约 7–12 天；马来西亚（巴生）约 7–14 天；印尼（雅加达）约 10–18 天。再加上订舱、报关清关和派送，通常门到门约 2–4 周。船期以实际为准。',
 'Port-to-port guide: Vietnam (HCMC/Hai Phong) about 3–7 days; Thailand (Laem Chabang/Bangkok) about 7–12 days; Malaysia (Port Klang) about 7–14 days; Indonesia (Jakarta) about 10–18 days. Add booking, customs and delivery — door to door is usually 2–4 weeks. Actual sailings vary.',
 '海运,时效,多久到,船期,sea freight,shipping time,transit,vận chuyển,đường biển,bao lâu,pengiriman laut,berapa hari'),
(320, 'shipping', 'EXW、FOB、CIF、DDP 是什么意思？', 'What do EXW, FOB, CIF and DDP mean?',
 'EXW 工厂交货：买方负责从工厂提货起的全部运输和费用。FOB 装运港船上交货：卖方负责到中国港口装船，海运费和保险由买方负责。CIF 成本加保险加运费：卖方付到目的港的海运费和保险，清关和派送由买方负责。DDP 完税后交货：卖方负责到门、含目的国关税，买方最省心。',
 'EXW: the buyer handles everything from the factory gate. FOB: the seller loads the goods onto the ship at the Chinese port; ocean freight and insurance are the buyer''s. CIF: the seller pays freight and insurance to the destination port; the buyer clears customs and delivers. DDP: the seller delivers to the door including import duties — easiest for the buyer.',
 'EXW,FOB,CIF,DDP,CFR,贸易术语,价格条款,incoterms,điều kiện giao hàng,syarat pengiriman'),
(330, 'shipping', '清关需要哪些文件？', 'Which documents are needed for customs clearance?',
 '一般需要：商业发票、装箱单、提单（B/L），以及中国—东盟原产地证（Form E），凭 Form E 进口到东盟国家可享受关税优惠。部分国家或阻燃产品还需要检测报告或进口许可。我们会随货准备出口文件。',
 'Usually: commercial invoice, packing list, bill of lading (B/L) and the China–ASEAN certificate of origin (Form E), which can reduce import duty in ASEAN countries. Some countries or FR products also need test reports or import permits. We prepare the export documents with the shipment.',
 '清关,报关,文件,单证,原产地证,Form E,提单,customs,clearance,documents,invoice,packing list,B/L,thông quan,chứng từ,bea cukai,dokumen'),
(340, 'shipping', '海运费怎么算？', 'How is sea freight calculated?',
 '拼柜按体积（立方米，CBM）或重量计费，取较大者（1 立方米约按 1 吨比较），通常 1 立方米起收；整柜按柜型一口价。另有起运港和目的港杂费、报关清关费。一卷 50 米左右的窗帘布约 0.1–0.2 立方米。具体运费请客服按您的订单报价。',
 'LCL is charged by volume (CBM) or weight, whichever is greater (1 m³ is compared with 1 tonne), usually with a 1 m³ minimum; FCL is a flat rate per container. Origin and destination charges and customs fees apply too. A roll of about 50 m of curtain fabric is roughly 0.1–0.2 m³. Our team will quote freight for your order.',
 '运费,海运费,立方,CBM,计费,费用,freight cost,shipping cost,price,cước,phí vận chuyển,ongkir,biaya kirim'),
(350, 'shipping', '货物怎么包装？', 'How are the goods packed?',
 '面料按卷包装：纸管卷绕，内套 PE 防潮袋，外包编织袋或纸箱；每卷贴有标签，外箱标签印有订单号、匿名代号、目的国和条形码，同一个订单号贯穿到您收货。',
 'Fabric is packed by roll: wound on a paper tube, sealed in a PE moisture bag and wrapped in woven bag or carton. Each roll is labelled, and the carton label shows the order number, an anonymous code, destination country and a barcode — the same order number all the way to delivery.',
 '包装,打包,标签,箱,packing,package,label,carton,đóng gói,kemasan'),
-- 转人工
(900, 'handoff', '怎么联系人工客服？', 'How do I reach a human agent?',
 '直接回复“人工”即可转接人工客服；也可以在“联系客服”里选择 WhatsApp、Zalo、微信或邮箱联系当地客服。',
 'Just reply "human" to reach an agent, or choose WhatsApp, Zalo, WeChat or email under Contact us to reach your local team.',
 '人工,客服,真人,human,agent,staff,nhân viên,manusia,agen')
) as v(s, topic, qz, qe, az, ae, kw)
where not exists (select 1 from cms_items where kind = 'faq');
