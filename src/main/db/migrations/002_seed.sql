-- 002_seed.sql: class levels, academic year, default settings, badges, habits
INSERT INTO class_levels (id, sort_order, age_band) VALUES
 ('kindergarten',0,'A'),('class-1',1,'A'),('class-2',2,'A'),
 ('class-3',3,'B'),('class-4',4,'B'),('class-5',5,'B'),
 ('class-6',6,'C'),('class-7',7,'C'),('class-8',8,'C'),
 ('advanced',9,'ADV');

INSERT INTO academic_years (id, label, is_current) VALUES ('ay-default','2025-26',1);

INSERT INTO settings (key, value, updated_at) VALUES
 ('school_name','',strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 ('default_locale','hi',strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 ('narration_default','on',strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 ('allow_self_registration','off',strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 ('inactivity_timeout_sec','120',strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 ('data_version','1',strftime('%Y-%m-%dT%H:%M:%fZ','now'));

-- Badge rules are data. Supported rule types are evaluated by the rule engine (T2.8).
INSERT INTO badges (id, rule_json, name_json, description_json, icon) VALUES
 ('scholar','{"type":"modules_completed","count":3}',
  '{"hi":"विद्वान","en":"Scholar"}','{"hi":"3 मिशन पूरे किए।","en":"Completed 3 missions."}','book-open'),
 ('achiever','{"type":"perfect_quiz","count":1}',
  '{"hi":"उपलब्धि विशेषज्ञ","en":"Achiever"}','{"hi":"एक क्विज़ में पूरे अंक।","en":"Full marks in a quiz."}','award'),
 ('clean-hands-champion','{"type":"family_completed","family":"hand","count":2}',
  '{"hi":"स्वच्छ हाथ चैंपियन","en":"Clean Hands Champion"}','{"hi":"हाथ की सफ़ाई के मिशन पूरे किए।","en":"Completed hand hygiene missions."}','hand'),
 ('water-guardian','{"type":"family_completed","family":"water","count":2}',
  '{"hi":"जल संरक्षक","en":"Water Guardian"}','{"hi":"पानी के मिशन पूरे किए।","en":"Completed water missions."}','droplets'),
 ('smile-champion','{"type":"family_completed","family":"dental","count":2}',
  '{"hi":"मुस्कान चैंपियन","en":"Smile Champion"}','{"hi":"दाँतों की सफ़ाई के मिशन पूरे किए।","en":"Completed dental missions."}','smile'),
 ('healthy-choice','{"type":"family_completed","family":"food","count":2}',
  '{"hi":"स्वस्थ विकल्प","en":"Healthy Choice"}','{"hi":"खाने के मिशन पूरे किए।","en":"Completed food missions."}','apple'),
 ('school-guardian','{"type":"family_completed","family":"school","count":2}',
  '{"hi":"विद्यालय संरक्षक","en":"School Guardian"}','{"hi":"विद्यालय की सफ़ाई के मिशन पूरे किए।","en":"Completed school hygiene missions."}','school'),
 ('hygiene-hero','{"type":"modules_completed","count":10}',
  '{"hi":"स्वच्छता नायक","en":"Hygiene Hero"}','{"hi":"10 मिशन पूरे किए।","en":"Completed 10 missions."}','shield-check');

INSERT INTO habits (id, label_json, icon) VALUES
 ('handwash-before-eating','{"hi":"खाने से पहले हाथ धोए","en":"Washed hands before eating"}','hand'),
 ('handwash-after-toilet','{"hi":"शौचालय के बाद हाथ धोए","en":"Washed hands after toilet"}','hand'),
 ('brush-teeth','{"hi":"दाँत साफ़ किए","en":"Brushed teeth"}','smile'),
 ('drink-safe-water','{"hi":"साफ़ पानी पिया","en":"Drank safe water"}','droplets'),
 ('keep-class-clean','{"hi":"कक्षा साफ़ रखी","en":"Kept the classroom clean"}','school');
