(function (global) {
  'use strict';

  function setAllText(selector, value) {
    document.querySelectorAll(selector).forEach(function (el) {
      el.textContent = value;
    });
  }

  function setAllHtml(selector, value) {
    document.querySelectorAll(selector).forEach(function (el) {
      el.innerHTML = value;
    });
  }

  // ── 랜딩 진입 판단 ─────────────────────────────────────────
  // index.html 진입을 landing.html 로 돌려야 하면 true. 쿼리 파라미터 없이 "어디서 왔는지(referrer)" 로 가른다.
  //   - 어드민 프리뷰 iframe → false (운영자가 "홈" 탭을 직접 볼 수 있어야 한다)
  //   - pages.landing.sections[0].enabled !== true → false (명시적으로 켠 경우만. 어드민 저장 시
  //     undefined 는 JSON 에서 키째 빠지므로, 누락을 '켜짐' 으로 보면 랜딩을 안 쓰는 숙소가 튕긴다)
  //   - 같은 사이트 안에서 넘어옴 → false (헤더 로고·메뉴, 랜딩의 자기 자신 카드)
  //   - 랜딩 카드에 등록된 연결 숙소 도메인에서 넘어옴 → false (그 숙소 랜딩의 카드를 눌러 온 경우)
  //   - 그 외(주소 직접 입력·즐겨찾기·검색/외부 링크) → true
  function shouldEnterLanding(landingPage) {
    if (window.top !== window.self) return false;

    var section = landingPage && landingPage.sections && landingPage.sections[0];
    if (!section || section.enabled !== true) return false;

    return !isFromSameSite() && !isFromLinkedProperty(section);
  }

  function getReferrerUrl() {
    try {
      return document.referrer ? new URL(document.referrer) : null;
    } catch (e) {
      return null;
    }
  }

  function isFromSameSite() {
    var ref = getReferrerUrl();
    return !!ref && ref.origin === window.location.origin;
  }

  // 크로스 도메인 referrer 는 브라우저 기본 정책상 origin 만 오므로 호스트로만 비교한다 (www. 유무는 무시).
  function isFromLinkedProperty(section) {
    var ref = getReferrerUrl();
    if (!ref) return false;

    var refHost = normalizeHost(ref.host);
    return ((section && section.about) || []).some(function (card) {
      var domain = card && typeof card.domain === 'string' ? card.domain.trim() : '';
      if (!domain) return false;
      try {
        var url = new URL(/^https?:\/\//i.test(domain) ? domain : 'https://' + domain);
        return normalizeHost(url.host) === refHost;
      } catch (e) {
        return false;
      }
    });
  }

  // 랜딩으로 이동을 시작했으면 true. location.replace 는 즉시 페이지를 떠나지 않으므로,
  // 그 사이 다른 매핑(헤더 등)이 끝나며 부르는 __tplReveal 이 index 를 잠깐 드러내지 않게 막는 데 쓴다.
  var leavingToLanding = false;

  function goToLanding() {
    leavingToLanding = true;
    window.location.replace('landing.html');
  }

  function normalizeHost(host) {
    return String(host || '').toLowerCase().replace(/^www\./, '');
  }

  function IndexMapper() {
    BaseDataMapper.call(this);
  }
  IndexMapper.prototype = Object.create(BaseDataMapper.prototype);
  IndexMapper.prototype.constructor = IndexMapper;

  IndexMapper.prototype.mapPage = function () {
    if (this.maybeRedirectToLanding()) return;

    this.mapPropertyNames();
    this.mapHero();
    this.mapRoomIntro();
    this.mapRoomSlides();
    this.mapBannerSlides();
    this.mapSpecialIntro();
    this.mapSpecialList();
    this.mapMenuSection();
    this.mapWideBanner();

    if (typeof window.initIndexSwipers === 'function') window.initIndexSwipers();
    if (typeof window.initParallax === 'function') window.initParallax();
  };

  // 루트 가드: 랜딩 진입 대상이면 index.html 진입을 landing.html 로 되돌린다 (판단은 shouldEnterLanding).
  IndexMapper.prototype.maybeRedirectToLanding = function () {
    if (!shouldEnterLanding(this.getPages().landing)) return false;

    goToLanding();
    return true;
  };

  IndexMapper.prototype.getSection = function () {
    var page = this.getPages().index;
    return (page && page.sections && page.sections[0]) || {};
  };

  // 숙소명 매핑
  IndexMapper.prototype.mapPropertyNames = function () {
    setAllText('[data-property-name-en]', this.getPropertyNameEn());
    // 히어로 세로 eyebrow 는 원본이 대문자다 (strong 은 원표기라 슬롯을 나눈다)
    setAllText('[data-property-name-en-caps]', (this.getPropertyNameEn() || '').toUpperCase());
    setAllText('[data-property-name]', this.getPropertyName());
    this.applyPropertyCaptions();
  };

  // 히어로 섹션
  IndexMapper.prototype.mapHero = function () {
    var hero = this.getSection().hero || {};
    var images = this.getSelectedImages(hero.images || []);

    var title = this.firstText(hero.title, this.getPropertyNameEn());
    var desc = this.firstText(hero.description, this.getProperty().subtitle);

    setAllText('[data-index-hero-title]', title);
    setAllHtml('[data-index-hero-description]', desc ? this.nl2br(desc) : '');

    var wrapper = document.querySelector('[data-index-hero-slides]');
    if (!wrapper) return;
    wrapper.innerHTML = '';

    if (!images.length) {
      var empty = document.createElement('div');
      empty.className = 'swiper-slide';
      ImageHelpers.applyBackgroundPlaceholder(empty, 'Hero Image');
      wrapper.appendChild(empty);
      return;
    }

    images.forEach(function (img) {
      var slide = document.createElement('div');
      slide.className = 'swiper-slide';
      if (img.url) {
        slide.style.backgroundImage = 'url(' + img.url + ')';
        slide.style.backgroundPosition = 'center';
        slide.style.backgroundSize = 'cover';
      }
      wrapper.appendChild(slide);
    });
  };

  // Room Preview 제목/설명
  IndexMapper.prototype.mapRoomIntro = function () {
    var essence = this.getSection().essence || {};
    var title = this.firstText(essence.title, "Room's Preview");
    var desc = this.firstText(essence.description, '');
    var nameEn = this.cleanText(this.getPropertyNameEn());
    var eyebrow = nameEn ? 'Welcome, ' + nameEn : 'Welcome';

    setAllText('[data-index-room-title]', title);
    setAllHtml('[data-index-room-description]', desc ? this.nl2br(desc) : '');
    setAllText('[data-index-room-eyebrow]', eyebrow);
  };

  // 객실 카드 슬라이드
  IndexMapper.prototype.mapRoomSlides = function () {
    this.renderRoomSlides('[data-index-room-slides]');
  };

  // 배너 슬라이드 (gallery images)
  IndexMapper.prototype.mapBannerSlides = function () {
    var gallery = this.getSection().gallery || {};
    var images = this.getSelectedImages(gallery.images || []);

    var wrapper = document.querySelector('[data-index-banner-slides]');
    if (!wrapper) return;
    wrapper.innerHTML = '';

    if (!images.length) {
      var empty = document.createElement('div');
      empty.className = 'swiper-slide';
      ImageHelpers.applyBackgroundPlaceholder(empty, 'Banner Image');
      wrapper.appendChild(empty);
      return;
    }

    images.forEach(function (img) {
      var slide = document.createElement('div');
      slide.className = 'swiper-slide';
      if (img.url) {
        slide.style.backgroundImage = 'url(' + img.url + ')';
        slide.style.backgroundPosition = 'center';
        slide.style.backgroundSize = 'cover';
      }
      wrapper.appendChild(slide);
    });
  };

  // Special 섹션 제목/설명
  IndexMapper.prototype.mapSpecialIntro = function () {
    var nameEn = this.cleanText(this.getPropertyNameEn());
    var title = nameEn ? nameEn.toUpperCase() + '<br />SPECIAL INFO' : 'SPECIAL INFO';
    // 원본은 "CAMINO POOLVILLA 부대시설" 처럼 숙소 영문명을 쓴다 (첫 시설명이 아니다)
    var desc = (nameEn || this.getPropertyName() || '') + ' 부대시설';

    setAllHtml('[data-index-special-title]', title);
    setAllText('[data-index-special-description]', desc);
  };

  // Special 카드 (base 공용 렌더러)
  IndexMapper.prototype.mapSpecialList = function () {
    this.renderSpecialCards('[data-index-special-list]');
  };

  // 직접 메뉴 섹션
  IndexMapper.prototype.mapMenuSection = function () {
    var nameEn = this.cleanText(this.getPropertyNameEn());
    var name = this.getPropertyName();
    var title = nameEn ? nameEn.toUpperCase() + '<br />DIRECT MENU' : name + '<br />DIRECT MENU';
    var desc = name + ' 바로가기메뉴';

    setAllHtml('[data-index-menu-title]', title);
    setAllText('[data-index-menu-description]', desc);

    // 3칸 이미지: 원본 .menu_li 사진을 크롤러가 signature.images 에 담아 보낸다.
    // 부족하면 갤러리(배너) → 객실 이미지 순으로 채운다.
    var self = this;
    var section = this.getSection();
    var pool = this.getSelectedImages((section.signature && section.signature.images) || []);
    if (pool.length < 3) {
      pool = pool.concat(this.getSelectedImages((section.gallery && section.gallery.images) || []));
    }
    if (pool.length < 3) {
      this.getRoomtypes().forEach(function (rt) {
        pool = pool.concat(self.getRoomtypeImages(rt, 'roomtype_interior'));
      });
    }

    document.querySelectorAll('[data-index-menu-images]').forEach(function (ul) {
      ul.querySelectorAll('li').forEach(function (li, i) {
        var el = li.querySelector('.img img');
        if (!el) return;
        var image = pool[i];
        if (image && image.url) {
          el.src = image.url;
          el.alt = self.cleanText(image.description) || '';
        } else {
          ImageHelpers.applyPlaceholder(el, '바로가기 이미지');
        }
      });
    });
  };

  // MAPPER: pages.index.sections[0].closing -> 페이지 맨 아래 와이드 배너 (closing 전용)
  IndexMapper.prototype.mapWideBanner = function () {
    var closing = this.getSection().closing || {};
    var images = this.getSelectedImages(closing.images || []);

    var title = this.firstText(closing.title, 'Healing & Repose');
    var desc = this.firstText(
      closing.description,
      '여유로움과 편안함이 있는 곳, ' + this.getPropertyName()
    );

    var bgEl = document.querySelector('[data-index-wide-bg]');
    if (bgEl) {
      if (images.length) {
        bgEl.classList.remove('empty-image-placeholder');
        bgEl.style.backgroundImage = 'url(' + images[0].url + ')';
        bgEl.style.backgroundPosition = 'center 60%';
        bgEl.style.backgroundSize = 'cover';
      } else {
        ImageHelpers.applyBackgroundPlaceholder(bgEl, '마무리 배너');
      }
    }

    setAllText('[data-index-wide-title]', title);
    setAllHtml('[data-index-wide-description]', desc ? this.nl2br(desc) : '');
  };

  document.addEventListener('DOMContentLoaded', function () {
    if (window.previewHandler) return;
    var mapper = new IndexMapper();
    mapper.initialize();
    global.indexMapperInstance = mapper;
  });

  // 조기 랜딩 가드 — 매핑을 기다리지 않고 이 스크립트가 로드되자마자 랜딩 여부부터 판단한다.
  //   standalone 에서는 preview-handler 가 어드민 데이터를 2초 기다린 뒤에야 index 를 매핑하는데,
  //   그 사이 헤더 매핑이 렌더 게이트를 먼저 풀어 매핑 전 index(히어로 < > 화살표 등)가 보였다가
  //   랜딩으로 넘어갔다. 판단이 끝날 때까지 __tplReveal 을 붙잡아 둔다.
  //   - 랜딩 진입 대상(shouldEnterLanding) → 화면을 풀지 않고 곧장 landing.html. 이동 판단 뒤에 헤더 매핑이
  //     끝나며 노출을 요청해도 무시한다 (판단 = 노출 허용으로 보면 페이지를 떠나기 직전 index 가 비친다)
  //   - 그 외 → 붙잡아 둔 노출을 그대로 진행 (기존과 같은 화면. JSON 한 번 더 읽는 시간만큼 늦게 뜰 수 있다)
  //   - 네트워크 실패/지연 대비 3초 뒤에는 무조건 판단을 끝낸다 (head 의 렌더 게이트 타임아웃과 같은 값)
  //   iframe(어드민 프리뷰)·내부 이동은 JSON 을 읽기 전에 바로 건너뛴다 (어차피 랜딩으로 안 보낸다).
  (function earlyLandingGate() {
    if (window.top !== window.self) return;
    if (isFromSameSite()) return;

    var reveal = window.__tplReveal;
    var decided = false;
    var pending = false;

    function finish() {
      if (decided) return;
      decided = true;
      if (pending && reveal) reveal();
    }

    window.__tplReveal = function () {
      if (leavingToLanding) return; // 랜딩으로 떠나는 중 — 노출하지 않는다
      if (decided) {
        if (reveal) reveal();
      } else {
        pending = true;
      }
    };

    setTimeout(function () {
      pending = true;
      finish();
    }, 3000);

    fetch('standard-template-data.json?t=' + Date.now())
      .then(function (res) {
        return res.json();
      })
      .then(function (data) {
        var customFields = (data && data.homepage && data.homepage.customFields) || (data && data.customFields) || {};
        var landing = customFields.pages && customFields.pages.landing;
        if (!decided && shouldEnterLanding(landing)) {
          decided = true;
          goToLanding(); // 노출하지 않고 이동한다 (이후 들어오는 노출 요청은 무시)
          return;
        }
        finish();
      })
      .catch(finish);
  })();

  global.IndexMapper = IndexMapper;
})(window);
