(function (global) {
  'use strict';

  function BaseDataMapper() {
    this.data = null;
    this.isDataLoaded = false;
  }

  BaseDataMapper.prototype.initialize = function () {
    var self = this;
    var url = 'standard-template-data.json?t=' + Date.now();
    return fetch(url)
      .then(function (res) {
        if (!res.ok) throw new Error('Failed to load standard-template-data.json');
        return res.json();
      })
      .then(function (json) {
        self.data = json;
        self.isDataLoaded = true;
        self.mapPage();
        if (window.__tplReveal) window.__tplReveal(); // 매핑 완료 → 화면 노출(페이드인)
      })
      .catch(function (err) {
        console.error('[BaseDataMapper] initialize error:', err);
        if (window.__tplReveal) window.__tplReveal(); // 실패해도 화면은 노출
      });
  };

  BaseDataMapper.prototype.mapPage = function () {};

  BaseDataMapper.prototype.updateData = function (newData) {
    this.data = newData;
    this.isDataLoaded = true;
    this.mapPage();
    if (window.__tplReveal) window.__tplReveal(); // 매핑 완료 → 화면 노출(페이드인)
  };

  // ── 데이터 접근 헬퍼 ──────────────────────────────────────
  BaseDataMapper.prototype.getProperty = function () {
    return (this.data && this.data.property) || {};
  };

  BaseDataMapper.prototype.getHomepage = function () {
    return (this.data && this.data.homepage) || {};
  };

  BaseDataMapper.prototype.getCustomFields = function () {
    return this.getHomepage().customFields || {};
  };

  // customFields.roomtypes (localhost / preview 경로 모두 대응)
  // 객실 목록의 단일 소스. rooms[] 는 roomtypes[i].id === rooms[j].id 매칭으로
  // 인원/평형/집기 등 상세값을 조회할 때만 쓴다.
  BaseDataMapper.prototype.getRoomtypes = function () {
    var cf = this.getCustomFields();
    if (cf.roomtypes && cf.roomtypes.length) return cf.roomtypes;
    if (this.data && this.data.customFields && this.data.customFields.roomtypes) {
      return this.data.customFields.roomtypes;
    }
    return cf.roomtypes || [];
  };

  BaseDataMapper.prototype.getPages = function () {
    // localhost 경로: this.data.homepage.customFields.pages
    var pagesFromHomepage = this.getCustomFields().pages;
    if (pagesFromHomepage && Object.keys(pagesFromHomepage).length > 0) {
      return pagesFromHomepage;
    }

    // preview 경로: this.data.customFields.pages
    if (this.data && this.data.customFields && this.data.customFields.pages) {
      return this.data.customFields.pages;
    }

    return {};
  };

  // customFields.property.name 우선, 없으면 property.name
  BaseDataMapper.prototype.getPropertyName = function () {
    var cf = this.getCustomFields();
    if (cf.property && cf.property.name) return cf.property.name;
    return this.getProperty().name || '';
  };

  // 숙소 소개 문구. 크롤러가 원본 .sld_txt > p 를 customFields.property.description 에
  // 담아 보내므로 그 값을 먼저 본다 (숙소마다 다른 문구다).
  BaseDataMapper.prototype.getPropertyDescription = function () {
    var cf = this.getCustomFields();
    var cfProperty = cf.property || {};
    var prop = this.getProperty();
    return this.firstText(cfProperty.description, prop.description, prop.subtitle);
  };

  // customFields.property 영문명 우선, 없으면 property.nameEn
  BaseDataMapper.prototype.getPropertyNameEn = function () {
    var cf = this.getCustomFields();
    var cfProperty = cf.property || {};
    return this.firstText(
      cfProperty.propertyUnameEn,
      cfProperty.propertyunameen,
      cfProperty.propertyNameEn,
      cfProperty.propertynameen,
      cfProperty.nameEn,
      this.getProperty().nameEn
    );
  };

  // homepage.images[0].logo 중 isSelected인 URL
  BaseDataMapper.prototype.getLogo = function () {
    var hp = this.getHomepage();
    var images = hp.images;
    if (!images || !images[0] || !images[0].logo) return '';
    var logos = images[0].logo;
    var selected = logos.find(function (l) {
      return l.isSelected;
    });
    return selected ? selected.url : logos[0] ? logos[0].url : '';
  };

  // property.realtimeBookingId
  // realtimeBookingId 는 "실시간예약링크" 같은 플레이스홀더/설명 문구가 그대로 들어올 수 있다.
  // 그걸 href 로 쓰면 상대경로로 해석돼 404 페이지가 새 탭으로 열리므로,
  // 실제 URL 로 보일 때만 링크로 취급하고 그 외에는 '#!'(비활성) 로 처리한다.
  BaseDataMapper.prototype.getBookingUrl = function () {
    var raw = this.getProperty().realtimeBookingId;
    if (typeof raw !== 'string') return '#!';

    var v = raw.trim();
    if (!v || v === '#!') return '#!';

    if (/^https?:\/\//i.test(v)) return v; // http(s)://...
    if (/^\/\//.test(v)) return 'https:' + v; // //도메인/...

    // 프로토콜 없이 도메인만 들어온 경우(booking.example.com/abc)는 https 를 붙여준다
    if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?([/?#]|$)/i.test(v)) return 'https://' + v;

    return '#!';
  };

  // ── 이미지 헬퍼 ──────────────────────────────────────────
  // isSelected=true인 이미지를 sortOrder 순으로 반환
  BaseDataMapper.prototype.getSelectedImages = function (images) {
    if (!images || !images.length) return [];
    return images
      .filter(function (img) {
        return img && img.isSelected && !img.isDeleted;
      })
      .sort(function (a, b) {
        return a.sortOrder - b.sortOrder;
      });
  };

  // 슬라이더 우측·하단 작은 사진 2장 몫 표시 (크롤러 규약).
  // 원본에서 슬라이더와 같은 컷을 쓰는 경우가 있어 URL 로는 구분할 수 없다.
  //
  // ⚠️ 마커는 description 에 있다. category 로 하면 어드민이 지운다 —
  //    homepage-initial-images.ts 의 convertImagesToHomepageImageUI 가
  //    pages.main.about 이미지를 화면 상태로 만들 때 category 를 'main_about' 으로 덮어쓴다.
  //    category 를 보던 예전 데이터도 계속 받는다.
  var IMG_BOX_MARK = 'img_box';

  function isImgBox(img) {
    if (!img) return false;
    return img.description === IMG_BOX_MARK || img.category === IMG_BOX_MARK;
  }

  BaseDataMapper.prototype.pickImgBox = function (images) {
    return (images || []).filter(isImgBox);
  };

  BaseDataMapper.prototype.excludeImgBox = function (images) {
    return (images || []).filter(function (img) {
      return !isImgBox(img);
    });
  };

  // 첫 번째 isSelected 이미지의 URL
  BaseDataMapper.prototype.getFirstSelectedImage = function (images) {
    var list = this.getSelectedImages(images);
    return list.length ? list[0].url : '';
  };

  // 데이터 변환 (스네이크 케이스 → 카멜 케이스)
  BaseDataMapper.prototype.convertToCamelCase = function (obj) {
    if (Array.isArray(obj)) {
      return obj.map((item) => this.convertToCamelCase(item));
    } else if (obj !== null && typeof obj === 'object') {
      return Object.keys(obj).reduce((result, key) => {
        const camelKey = key.replace(/_([a-z])/g, (_, letter) => letter.toUpperCase());
        result[camelKey] = this.convertToCamelCase(obj[key]);
        return result;
      }, {});
    }
    return obj;
  };

  // ── DOM 유틸 ────────────────────────────────────────────
  BaseDataMapper.prototype.setTextIfExist = function (selector, value) {
    var el = document.querySelector(selector);
    if (el && value !== undefined && value !== null) el.textContent = value;
  };

  BaseDataMapper.prototype.setAttrIfExist = function (selector, attr, value) {
    var el = document.querySelector(selector);
    if (el && value) el.setAttribute(attr, value);
  };

  BaseDataMapper.prototype.setAllAttr = function (selector, attr, value) {
    document.querySelectorAll(selector).forEach(function (el) {
      if (value) el.setAttribute(attr, value);
    });
  };

  // ── 교차 배너(.sub_img_bnr) 공용 유틸 ─────────────────────
  // room / facility 두 페이지가 같은 마크업을 쓴다.
  // 설명 문구가 비어 올 때 쓰는 폴백 카피 — 원본 사이트의 공통 영문 카피.
  BaseDataMapper.prototype.BNR_FALLBACK_DESC_HTML =
    'Stay with your beloved companion <br>In a clean, cozy cabin. <br>Enjoy a happy moment with your companion.';

  // 원본 레이아웃이 li 2개 고정(좌 img+txt / 우 txt+img)이라 노출 이미지 수를 제한한다
  BaseDataMapper.prototype.BNR_MAX = 2;

  // 하단 와이드 배너(.main_pic) 설명 폴백 — 원본 사이트의 템플릿 기본 카피.
  // index.closing 을 index.html / main.html 이 공유하므로 여기에 둔다.
  // closing.description 에 값이 있으면 항상 그 값이 우선한다.
  BaseDataMapper.prototype.CLOSING_FALLBACK_DESC_HTML =
    'Stays with sea views in all rooms have crispy duvets and cute props. ' +
    '<br />There is also a panoramic sea view and sunshine every morning.';

  // 텍스트 이스케이프 + 줄바꿈(\n) → <br />
  BaseDataMapper.prototype.nl2br = function (text) {
    return String(text)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/\n/g, '<br />');
  };

  // ── 숙소명이 들어가는 문장 ───────────────────────────────
  // [data-property-caption="{name}의 객실을 소개합니다."] 처럼 템플릿 문자열을 속성에 두고
  // {name} / {nameEn} 을 치환한다.
  //
  // HTML 에 <span data-property-name></span>의 객실을… 형태로 두면
  // prettier(htmlWhitespaceSensitivity: ignore)가 인라인 텍스트를 줄바꿈하면서
  // 조사 앞에 공백이 끼어 "펜션 의 객실을" 로 렌더된다. 그래서 문장 전체를 매퍼가 조립한다.
  BaseDataMapper.prototype.applyPropertyCaptions = function () {
    var name = this.getPropertyName();
    var nameEn = this.getPropertyNameEn();

    document.querySelectorAll('[data-property-caption]').forEach(function (el) {
      var tpl = el.getAttribute('data-property-caption') || '';
      el.innerHTML = tpl
        .replace(/\{name\}/g, name)
        .replace(/\{nameEn\}/g, nameEn)
        .replace(/\\n/g, '<br />');
    });
  };

  // 서브페이지 히어로 설명.
  // 원본은 about / view / traffic / travel / reservation · 그리고 사이트(camino · julietta ·
  // 달뜨는바다)까지 전부 같은 고정 문구다 → 숙소 데이터가 아니라 템플릿 장식이다.
  // 백오피스에서 hero.description 을 채우면 그 값이 우선한다.
  BaseDataMapper.prototype.SUB_HERO_DESCRIPTION =
    'This place provides the best time for those who are staying';

  BaseDataMapper.prototype.getSubHeroDescription = function (hero) {
    return this.firstText((hero || {}).description, this.SUB_HERO_DESCRIPTION);
  };

  // 이용안내에서 채널 전용 블록 걷어내기
  //
  // 어드민은 블록정보 탭의 켜진 블록을 `[블록명]\n내용` 으로 이어 붙여 `property.usageGuide` 를 만든다.
  // 2026-12-04 에 생긴 Trip 채널 문구 블록 4개(info_intro 소개 · info_resv 예약안내 ·
  // info_traffic 교통정보 · info_etc_airbnb 시설안내(에어비앤비))도 어드민이 채널 전용으로
  // 빼지 않아 이용안내 뒤에 붙는다. 내용이 앞 블록(입퇴실 · 인원추가 · 바베큐 · 애견)을
  // 통째로 되풀이해서 홈페이지 이용안내가 두세 번 중복으로 보였다(2026-12-07 강릉 수와래).
  // ⚠️ 블록 머리(`[블록명]`)는 첫 줄이거나 빈 줄 바로 다음 줄이다 — 블록 안 소제목
  //    (`[주변관광지]` 처럼 머리 바로 아래 붙은 줄)은 머리로 보지 않는다.
  // ⚠️ 다 걷어내 비면 '' 를 돌려줘 호출부 firstText 가 다음 폴백으로 넘어가게 한다.
  var CHANNEL_BLOCK_TITLES = ['소개', '예약안내', '교통정보', '시설안내(에어비앤비)'];
  BaseDataMapper.prototype.stripChannelBlocks = function (value) {
    if (value === null || value === undefined) return value;
    var lines = String(value).replace(/\r\n?/g, '\n').split('\n');
    var out = [];
    var skipping = false;
    for (var i = 0; i < lines.length; i++) {
      var m = /^\[(.+)\]$/.exec(lines[i].trim());
      if (m && (i === 0 || lines[i - 1].trim() === '')) {
        skipping = CHANNEL_BLOCK_TITLES.indexOf(m[1].trim()) !== -1;
      }
      if (!skipping) out.push(lines[i]);
    }
    return out
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  };

  // ── 텍스트 정규화 ───────────────────────────────────────
  // 백오피스에서 빈 값이 공백 한 칸(' ')으로 내려오는 경우가 흔하다.
  // 그대로 두면 truthy 라서 폴백이 동작하지 않으므로, 공백만 있는 값은 '' 로 본다.
  BaseDataMapper.prototype.cleanText = function (value) {
    if (value === undefined || value === null) return '';
    var s = String(value).trim();
    return s;
  };

  // 앞에서부터 비어있지 않은 첫 값을 고른다 (폴백 체인)
  BaseDataMapper.prototype.firstText = function () {
    for (var i = 0; i < arguments.length; i++) {
      var s = this.cleanText(arguments[i]);
      if (s) return s;
    }
    return '';
  };

  // ── 객실 공용 유틸 ──────────────────────────────────────
  // index / layout-map / room 세 페이지가 같은 구조 문자열을 쓴다.

  // totalRoomCount 키 → 한글 라벨 (값이 1 이상인 항목만 나열)
  BaseDataMapper.prototype.ROOM_COUNT_LABELS = {
    bedroom: '침대룸',
    bathroom: '화장실',
    livingRoom: '거실',
    ondol: '온돌룸',
    kitchen: '주방'
  };

  // roomtypes[i].id === rooms[j].id 매칭으로 상세 객실 정보를 조회
  BaseDataMapper.prototype.findRoomById = function (id) {
    var rooms = (this.data && this.data.rooms) || [];
    for (var i = 0; i < rooms.length; i++) {
      if (rooms[i].id === id) return rooms[i];
    }
    return null;
  };

  // 객실명. roomtypes[i] 에 name 이 없는 응답이 흔하므로
  // 같은 id 의 rooms[j].name 으로 폴백한다 (동일 엔티티).
  BaseDataMapper.prototype.getRoomtypeName = function (roomtype) {
    if (!roomtype) return '';
    var room = this.findRoomById(roomtype.id);
    return this.firstText(roomtype.name, room && room.name);
  };

  // 객실 메뉴/미리보기 그룹 규칙.
  // roomtypes[].groupName 이 하나라도 있으면 groupName 을 메뉴명으로 쓰고,
  // 같은 그룹의 첫 번째 객실 id 로 상세 페이지에 진입한다.
  BaseDataMapper.prototype.getRoomGroupName = function (roomtype) {
    return this.firstText(roomtype && roomtype.groupName);
  };

  BaseDataMapper.prototype.hasRoomGroups = function (roomtypes) {
    var self = this;
    return (roomtypes || []).some(function (rt) {
      return !!self.getRoomGroupName(rt);
    });
  };

  BaseDataMapper.prototype.getRoomMenuItems = function () {
    var self = this;
    var roomtypes = this.getRoomtypes();
    if (!this.hasRoomGroups(roomtypes)) {
      return roomtypes.map(function (rt) {
        return { label: self.getRoomtypeName(rt), roomtype: rt, roomtypes: [rt] };
      });
    }

    var seen = {};
    var items = [];
    roomtypes.forEach(function (rt) {
      var groupName = self.getRoomGroupName(rt);
      // 그룹 숙소에서는 미그룹 객실을 메뉴에 내지 않는다.
      // 원본 헤더가 그룹만 노출하고, 미그룹 객실은 목록 / Room Preview 로만 도달한다.
      // (Room Preview 는 roomtypes[] 전체를 그리므로 영향 없다)
      if (!groupName) return;

      var label = groupName || self.getRoomtypeName(rt);
      if (!String(label).trim()) return;

      var key = groupName ? 'group:' + groupName : 'room:' + rt.id;
      if (!seen[key]) {
        seen[key] = { label: label, groupName: groupName, roomtype: rt, roomtypes: [rt] };
        items.push(seen[key]);
      } else {
        seen[key].roomtypes.push(rt);
      }
    });
    return items;
  };

  BaseDataMapper.prototype.getRoomMenuLabel = function (item) {
    return (item && item.label) || '';
  };

  BaseDataMapper.prototype.getRoomMenuRoomtype = function (item) {
    return (item && item.roomtype) || item;
  };

  BaseDataMapper.prototype.getRoomMenuLink = function (item) {
    var roomtype = this.getRoomMenuRoomtype(item);
    return './room.html?room_id=' + (roomtype && roomtype.id);
  };

  // ── 객실 미리보기(layout-map) 사용 여부 ──────────────────
  // layout-map.html 이 404 로 보내는 기준과 같아야 한다.
  // C2 는 enabled=false 일 때만 꺼짐이다. layoutMap.sections 가 빈 배열로 내려오는
  // 응답이 흔해서, 섹션이 없으면 폴백으로 페이지를 그린다(= 켜짐).
  BaseDataMapper.prototype.isLayoutMapEnabled = function () {
    var page = this.getPages().layoutMap;
    var section = page && page.sections && page.sections[0];
    return !(section && section.enabled === false);
  };

  // 대메뉴 ROOMS 가 갈 곳.
  //   미리보기 켜짐 → layout-map.html (객실 목록 + 배치도)
  //   미리보기 꺼짐 → 첫 번째 객실 상세 (헤더 객실 메뉴의 첫 항목과 같은 곳)
  // 객실이 하나도 없으면 갈 곳이 없으므로 null — 호출부가 원래 href 를 둔다.
  BaseDataMapper.prototype.getRoomsEntryLink = function () {
    if (this.isLayoutMapEnabled()) return './layout-map.html';
    var self = this;
    var link = null;
    this.getRoomMenuItems().some(function (item) {
      if (!String(self.getRoomMenuLabel(item)).trim()) return false;
      link = self.getRoomMenuLink(item);
      return true;
    });
    return link;
  };

  BaseDataMapper.prototype.isRoomMenuItemActive = function (item, currentId) {
    if (!item || !currentId) return false;
    return (item.roomtypes || []).some(function (rt) {
      return String(rt && rt.id) === String(currentId);
    });
  };

  // "원룸형/ 침대룸 화장실 주방" 형태의 구조 문자열
  BaseDataMapper.prototype.formatRoomStructure = function (room) {
    if (!room) return '';
    var labels = this.ROOM_COUNT_LABELS;
    var counts = room.totalRoomCount || {};
    var parts = Object.keys(labels)
      .filter(function (key) {
        return Number(counts[key]) >= 1;
      })
      .map(function (key) {
        return labels[key];
      });

    var structure = (room.roomStructures && room.roomStructures[0]) || '';
    if (!structure && !parts.length) return '';
    if (!parts.length) return structure;
    if (!structure) return parts.join(' ');
    return structure + '/ ' + parts.join(' ');
  };

  // rooms[].size 는 제곱미터(㎡). 화면에는 평으로 환산해 노출한다.
  // 1평 = 3.305785㎡, 소수 1자리. 예) 62.81㎡ → "19평"
  BaseDataMapper.prototype.toPyeong = function (sqm) {
    var n = Number(sqm);
    if (!n || isNaN(n)) return '';
    return Math.round((n / 3.305785) * 10) / 10 + '평';
  };

  // roomtypes[i].images 중 특정 category 만 isSelected + sortOrder 순으로 반환
  // category 예) 'roomtype_thumbnail' | 'roomtype_interior' | 'roomtype_exterior'
  BaseDataMapper.prototype.getRoomtypeImages = function (roomtype, category) {
    var images = (roomtype && roomtype.images) || [];
    var filtered = images.filter(function (img) {
      return img.category === category;
    });
    var selected = this.getSelectedImages(filtered);
    // isSelected 가 하나도 없으면 카테고리 전체를 sortOrder 순으로 폴백
    if (selected.length) return selected;
    return filtered.slice().sort(function (a, b) {
      return a.sortOrder - b.sortOrder;
    });
  };

  // ── 외부 전경(Landscape) 이미지 ─────────────────────────
  // 원본 사이트의 "외경보기(view.html)" 갤러리 소스.
  // A 는 백오피스 편집 화면이 8개뿐이라 원본의 `펜션소개`+`외경보기` 두 페이지를
  // main.html 하나로 병합했다. 그 안에서 두 페이지를 이렇게 나눠 담는다.
  //   main.hero    = 펜션소개 (히어로 배경 / 소개 문구 / 상단 3분할)
  //   main.about[] = 외경보기 (소개 블록 밴드 / 외경 갤러리 / 하단 3분할)
  // 따라서 외경 갤러리는 about[] 블록의 이미지를 순서대로 평탄화해 쓴다.
  // index.html 의 Healing Place 도 같은 소스를 본다.
  BaseDataMapper.prototype.getLandscapeImages = function () {
    var self = this;
    var mainPage = this.getPages().main;
    var section = (mainPage && mainPage.sections && mainPage.sections[0]) || {};
    var blocks = Array.isArray(section.about) ? section.about : [];

    var list = [];
    blocks.forEach(function (block) {
      self.getSelectedImages((block && block.images) || []).forEach(function (img) {
        var dup = list.some(function (p) {
          return p.url === img.url;
        });
        if (!dup) list.push(img);
      });
    });
    if (list.length) return list;

    // about[] 이 비어 있을 때만 폴백
    var heroImages = this.getSelectedImages((section.hero && section.hero.images) || []);
    if (heroImages.length) return heroImages;

    var propImages = this.getProperty().images || [];
    var exterior = (propImages[0] && propImages[0].exterior) || [];
    var selected = this.getSelectedImages(exterior);
    return selected.length ? selected : exterior.slice();
  };

  // 객실 평면도 소스.
  // 크롤러가 원본 객실 상세의 평면도 영역에서 이미지를 찾았을 때만 이 필드/카테고리를 채운다.
  BaseDataMapper.prototype.getRoomFloorplanImages = function (roomtype) {
    if (!roomtype) return [];

    var direct =
      roomtype.floorplanImages ||
      roomtype.floorplans ||
      (roomtype.floorplan && roomtype.floorplan.images) ||
      [];
    if (direct && !Array.isArray(direct)) direct = [direct];

    var selectedDirect = this.getSelectedImages(direct);
    if (direct.length) return selectedDirect.length ? selectedDirect : direct;

    var images = roomtype.images || [];
    var filtered = images.filter(function (img) {
      return /^(roomtype_)?floorplan$|^room_floorplan$|^floor_plan$/i.test(img.category || '');
    });
    var selected = this.getSelectedImages(filtered);
    return selected.length ? selected : filtered.slice();
  };

  BaseDataMapper.prototype.getRoomFloorplanImage = function (roomtype) {
    var images = this.getRoomFloorplanImages(roomtype);
    return images.length ? images[0] : null;
  };

  // ── 배경 이미지 유틸 ────────────────────────────────────
  // url 이 있으면 cover 배경, 없으면 매핑 위치 안내용 placeholder
  BaseDataMapper.prototype.setBackground = function (el, url, label) {
    if (!el) return;
    if (url) {
      el.style.backgroundImage = 'url(' + url + ')';
      el.style.backgroundRepeat = 'no-repeat';
      el.style.backgroundPosition = 'center';
      el.style.backgroundSize = 'cover';
      el.classList.remove('empty-image-placeholder');
    } else {
      ImageHelpers.applyBackgroundPlaceholder(el, label);
    }
  };

  // ── 객실 슬라이드 공용 렌더러 ────────────────────────────
  // index.html / layout-map.html / room.html 이 같은 객실 카드 구조를 쓴다.
  //   <a class="spe_list"> overlay / .img(thumbnail) / strong 객실명
  //   / p 구조 문자열 / .btn_more "Read More"
  BaseDataMapper.prototype.renderRoomSlides = function (selector) {
    var self = this;
    var roomtypes = this.getRoomtypes();

    document.querySelectorAll(selector).forEach(function (wrapper) {
      wrapper.innerHTML = '';

      // Room Preview 카드는 groupName 과 무관하게 **항상 전체 객실**을 깐다.
      // 그룹으로 접히는 곳은 헤더 ROOMS 메뉴와 객실 상세 탭뿐이고,
      // 카드는 저마다 자기 객실 상세로 연결한다.
      roomtypes.forEach(function (rt) {
        // 원본이 내려둔 객실은 카드도 내지 않는다 — 그룹도 없고 사진도 없으면 보여줄 게 없다.
        // (kalcamping: 원본 상세가 본문뿐인 껍데기. 백오피스는 숙소관리 DB 객실명을 합쳐
        //  보여주므로 이름만으로는 걸러지지 않는다)
        // 크롤러가 이름·사진을 못 읽은 경우는 groupName 이 남아 있어 여기서 걸리지 않는다.
        if (rt && !self.getRoomGroupName(rt) && !(rt.images || []).length) return;

        var name = self.getRoomtypeName(rt);
        if (!String(name).trim() || !rt) return;

        var thumbs = self.getRoomtypeImages(rt, 'roomtype_thumbnail');
        var thumbUrl = thumbs.length ? thumbs[0].url : '';
        if (!thumbUrl) {
          // thumbnail 이 없으면 interior 첫 장으로 폴백
          var interiors = self.getRoomtypeImages(rt, 'roomtype_interior');
          thumbUrl = interiors.length ? interiors[0].url : '';
        }

        var link = './room.html?room_id=' + rt.id;

        var slide = document.createElement('div');
        slide.className = 'swiper-slide';

        // 카드 전체를 덮는 링크 (원본 a.link)
        var overlay = document.createElement('a');
        overlay.className = 'link';
        overlay.href = link;

        var box = document.createElement('div');
        box.className = 'box';

        var img = document.createElement('div');
        img.className = 'img';
        self.setBackground(img, thumbUrl, '객실 이미지');

        var txt = document.createElement('div');
        txt.className = 'txt';

        var strong = document.createElement('strong');
        strong.textContent = name;

        var more = document.createElement('a');
        more.className = 'btn_more';
        more.href = link;
        more.textContent = 'DETAIL VIEW';

        txt.appendChild(strong);
        txt.appendChild(more);
        box.appendChild(img);
        box.appendChild(txt);
        slide.appendChild(overlay);
        slide.appendChild(box);
        wrapper.appendChild(slide);
      });
    });
  };

  // ── 시설 카드 공용 렌더러 ───────────────────────────────
  // index 하단 SPECIAL / special 하단 SPECIAL 이 같은 마크업을 쓴다.
  // swiper-slide > .box > a.link + .img + .txt(strong + p)
  BaseDataMapper.prototype.renderSpecialCards = function (selector) {
    var self = this;
    var facilities = this.getProperty().facilities || [];

    document.querySelectorAll(selector).forEach(function (container) {
      container.innerHTML = '';

      facilities.forEach(function (f) {
        var slide = document.createElement('div');
        slide.className = 'swiper-slide';

        var box = document.createElement('div');
        box.className = 'box';

        var link = document.createElement('a');
        link.className = 'link';
        link.href = './facility.html?id=' + f.id;

        var img = document.createElement('div');
        img.className = 'img';
        var url = self.getFirstSelectedImage(f.images || []);
        if (url) {
          img.style.backgroundImage = 'url(' + url + ')';
        } else {
          ImageHelpers.applyBackgroundPlaceholder(img, '부대시설 이미지');
        }

        var txt = document.createElement('div');
        txt.className = 'txt';

        var strong = document.createElement('strong');
        strong.textContent = self.firstText(f.nameEn, f.name);

        // 원본은 strong=영문명 / p=한글명 구조지만 facilities[] 에 nameEn 이
        // 없는 응답이 일반적이라 strong 이 한글명으로 폴백된다.
        // 그때 p 까지 한글명을 넣으면 같은 문구가 두 번 나오므로 p 를 숨긴다.
        var p = document.createElement('p');
        p.textContent = self.cleanText(f.nameEn) ? self.cleanText(f.name) : '';
        if (!p.textContent) p.style.display = 'none';

        txt.appendChild(strong);
        txt.appendChild(p);
        box.appendChild(link);
        box.appendChild(img);
        box.appendChild(txt);
        slide.appendChild(box);
        container.appendChild(slide);
      });
    });
  };

  // ── 객실 탭 네비 공용 렌더러 ─────────────────────────────
  // layout-map.html / room.html 의 .sub_cate_wrap ul.
  // 첫 번째 li("미리보기")는 유지하고 그 뒤에 객실 li 를 생성한다.
  // currentId 와 일치하는 항목에 .on 을 준다 (없으면 미리보기가 .on).
  // ── 객실 탭 네비 공용 렌더러 ─────────────────────────────
  // layout-map.html / room.html 의 `.sub_cate_wrap ul`.
  // 첫 번째 li("미리보기")는 유지하고 그 뒤에 항목을 생성한다.
  //
  // 그룹 모드에서 **그룹 안에 들어오면 그 그룹의 객실만 보여준다.**
  // 헤더 메뉴는 그룹명 하나로 접어 두는데(getRoomMenuItems), 상세 페이지에서도
  // 그대로 접으면 그룹의 첫 객실 외에는 갈 방법이 없다.
  //
  //   그룹 A동(3실) 안에서 볼 때 →  미리보기 | 객실1 | 객실2 | 객실3
  //   그룹 밖(미리보기 / 미그룹 객실) →  미리보기 | A동 | B동 | 미그룹객실…
  //
  // 다른 그룹은 이 줄에 섞지 않는다. 그룹명과 객실명이 나란히 놓이면
  // 부모/자식이 형제처럼 보인다. 다른 그룹으로는 헤더 ROOMS 메뉴나
  // `미리보기`(layout-map)를 거쳐 이동한다.
  //
  // 멤버가 1실인 그룹은 펼치지 않는다. 펼쳐 봐야 항목이 하나뿐이라
  // 탭이 비다시피 하고 그룹명과 객실명이 1:1 이라 의미도 없다.
  BaseDataMapper.prototype.renderRoomNav = function (selector, currentId) {
    var self = this;
    var roomItems = this.getRoomMenuItems();

    function appendItem(ul, label, href, active) {
      if (!String(label).trim()) return;
      var li = document.createElement('li');
      li.setAttribute('data-generated', 'room');
      if (active) li.className = 'on';
      var a = document.createElement('a');
      a.href = href;
      a.textContent = label;
      a.title = label;
      li.appendChild(a);
      ul.appendChild(li);
    }

    document.querySelectorAll(selector).forEach(function (ul) {
      // 이전 생성분 제거 (preview 재렌더 대비)
      ul.querySelectorAll('[data-generated="room"]').forEach(function (li) {
        li.remove();
      });

      // 첫 li 는 "미리보기"(layout-map) 다. 미리보기가 꺼져 있으면 눌러도 404 이므로 숨긴다.
      var first = ul.querySelector('li');
      if (first) {
        first.className = currentId ? '' : 'on';
        first.style.display = self.isLayoutMapEnabled() ? '' : 'none';
      }

      // 현재 객실이 속한 그룹(멤버 2실 이상)을 찾는다
      var group = null;
      roomItems.forEach(function (item) {
        var members = (item && item.roomtypes) || [];
        if (members.length > 1 && self.isRoomMenuItemActive(item, currentId)) group = item;
      });

      // 그룹 안이면 그 그룹의 객실만 보여준다
      if (group) {
        group.roomtypes.forEach(function (rt) {
          appendItem(
            ul,
            self.getRoomtypeName(rt),
            './room.html?room_id=' + rt.id,
            String(rt.id) === String(currentId)
          );
        });
        return;
      }

      // 그룹 밖이면 헤더 메뉴와 같은 목록(그룹명 + 미그룹 객실)
      roomItems.forEach(function (item) {
        appendItem(
          ul,
          self.getRoomMenuLabel(item),
          self.getRoomMenuLink(item),
          self.isRoomMenuItemActive(item, currentId)
        );
      });
    });
  };

  // ── 연락처 정규화 ────────────────────────────────────────
  // BFF의 property.contactPhone 은 문자열 배열(string[])로 내려온다.
  // 배포 시점 차이로 문자열/누락도 들어올 수 있으므로 셋 다 허용해 문자열 배열로 정규화한다.
  // 계약 타입(총판A/총판B/판매대행) 분기는 BFF가 판단하므로 템플릿은 받은 배열을 그대로 렌더링한다.
  BaseDataMapper.prototype.toPhoneList = function (value) {
    var fallbackPhone = '1833-9306';
    var list = [];
    if (Array.isArray(value)) {
      list = value.filter(function (v) {
        return typeof v === 'string' && v.trim();
      });
    } else if (typeof value === 'string' && value.trim()) {
      list = [value];
    }
    return list.length > 0 ? list : [fallbackPhone];
  };

  // ── SEO 메타태그 업데이트 ──────────────────────────────────────
  BaseDataMapper.prototype.updateMetaTags = function (pageSEO) {
    var hp = this.getHomepage();
    var globalSEO = (hp && hp.seo) || {};
    var finalSEO = Object.assign({}, globalSEO, pageSEO || {});

    if (Object.keys(finalSEO).length > 0) {
      this.updateSEOInfo(finalSEO);
    }
  };

  BaseDataMapper.prototype.updateSEOInfo = function (seo) {
    if (!seo) return;

    // name 기반 meta 태그를 upsert (값 없으면 태그 생성 안 함 → 빈 태그 방지)
    function upsertMetaByName(name, content) {
      if (!content) return;
      var meta = document.head.querySelector('meta[name="' + name + '"]');
      if (!meta) {
        meta = document.createElement('meta');
        meta.setAttribute('name', name);
        document.head.appendChild(meta);
      }
      meta.setAttribute('content', content);
    }

    if (seo.title) {
      var titleEl =
        document.querySelector('title[data-page-title]') || document.querySelector('title');
      if (titleEl) titleEl.textContent = seo.title;
    }

    upsertMetaByName('description', seo.description);
    upsertMetaByName('keywords', seo.keywords);
    upsertMetaByName('naver-site-verification', seo.naverSiteVerification);
    upsertMetaByName('google-site-verification', seo.googleSiteVerification);
  };

  global.BaseDataMapper = BaseDataMapper;
})(window);
