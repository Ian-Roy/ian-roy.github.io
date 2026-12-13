// node_modules/d3-array/dist/d3-array.mjs
function ascending(a2, b) {
  return a2 == null || b == null ? NaN : a2 < b ? -1 : a2 > b ? 1 : a2 >= b ? 0 : NaN;
}
function descending(a2, b) {
  return a2 == null || b == null ? NaN : b < a2 ? -1 : b > a2 ? 1 : b >= a2 ? 0 : NaN;
}
function bisector(f) {
  let compare1, compare2, delta;
  if (f.length !== 2) {
    compare1 = ascending;
    compare2 = (d, x2) => ascending(f(d), x2);
    delta = (d, x2) => f(d) - x2;
  } else {
    compare1 = f === ascending || f === descending ? f : zero;
    compare2 = f;
    delta = f;
  }
  function left(a2, x2, lo = 0, hi = a2.length) {
    if (lo < hi) {
      if (compare1(x2, x2) !== 0) return hi;
      do {
        const mid = lo + hi >>> 1;
        if (compare2(a2[mid], x2) < 0) lo = mid + 1;
        else hi = mid;
      } while (lo < hi);
    }
    return lo;
  }
  function right(a2, x2, lo = 0, hi = a2.length) {
    if (lo < hi) {
      if (compare1(x2, x2) !== 0) return hi;
      do {
        const mid = lo + hi >>> 1;
        if (compare2(a2[mid], x2) <= 0) lo = mid + 1;
        else hi = mid;
      } while (lo < hi);
    }
    return lo;
  }
  function center(a2, x2, lo = 0, hi = a2.length) {
    const i = left(a2, x2, lo, hi - 1);
    return i > lo && delta(a2[i - 1], x2) > -delta(a2[i], x2) ? i - 1 : i;
  }
  return { left, center, right };
}
function zero() {
  return 0;
}
function number(x2) {
  return x2 === null ? NaN : +x2;
}
var ascendingBisect = bisector(ascending);
var bisectRight = ascendingBisect.right;
var bisectLeft = ascendingBisect.left;
var bisectCenter = bisector(number).center;
var blur2 = Blur2(blurf);
var blurImage = Blur2(blurfImage);
function Blur2(blur) {
  return function(data, rx, ry = rx) {
    if (!((rx = +rx) >= 0)) throw new RangeError("invalid rx");
    if (!((ry = +ry) >= 0)) throw new RangeError("invalid ry");
    let { data: values, width, height } = data;
    if (!((width = Math.floor(width)) >= 0)) throw new RangeError("invalid width");
    if (!((height = Math.floor(height !== void 0 ? height : values.length / width)) >= 0)) throw new RangeError("invalid height");
    if (!width || !height || !rx && !ry) return data;
    const blurx = rx && blur(rx);
    const blury = ry && blur(ry);
    const temp = values.slice();
    if (blurx && blury) {
      blurh(blurx, temp, values, width, height);
      blurh(blurx, values, temp, width, height);
      blurh(blurx, temp, values, width, height);
      blurv(blury, values, temp, width, height);
      blurv(blury, temp, values, width, height);
      blurv(blury, values, temp, width, height);
    } else if (blurx) {
      blurh(blurx, values, temp, width, height);
      blurh(blurx, temp, values, width, height);
      blurh(blurx, values, temp, width, height);
    } else if (blury) {
      blurv(blury, values, temp, width, height);
      blurv(blury, temp, values, width, height);
      blurv(blury, values, temp, width, height);
    }
    return data;
  };
}
function blurh(blur, T, S, w, h) {
  for (let y2 = 0, n = w * h; y2 < n; ) {
    blur(T, S, y2, y2 += w, 1);
  }
}
function blurv(blur, T, S, w, h) {
  for (let x2 = 0, n = w * h; x2 < w; ++x2) {
    blur(T, S, x2, x2 + n, w);
  }
}
function blurfImage(radius2) {
  const blur = blurf(radius2);
  return (T, S, start, stop, step) => {
    start <<= 2, stop <<= 2, step <<= 2;
    blur(T, S, start + 0, stop + 0, step);
    blur(T, S, start + 1, stop + 1, step);
    blur(T, S, start + 2, stop + 2, step);
    blur(T, S, start + 3, stop + 3, step);
  };
}
function blurf(radius2) {
  const radius0 = Math.floor(radius2);
  if (radius0 === radius2) return bluri(radius2);
  const t = radius2 - radius0;
  const w = 2 * radius2 + 1;
  return (T, S, start, stop, step) => {
    if (!((stop -= step) >= start)) return;
    let sum = radius0 * S[start];
    const s0 = step * radius0;
    const s1 = s0 + step;
    for (let i = start, j = start + s0; i < j; i += step) {
      sum += S[Math.min(stop, i)];
    }
    for (let i = start, j = stop; i <= j; i += step) {
      sum += S[Math.min(stop, i + s0)];
      T[i] = (sum + t * (S[Math.max(start, i - s1)] + S[Math.min(stop, i + s1)])) / w;
      sum -= S[Math.max(start, i - s0)];
    }
  };
}
function bluri(radius2) {
  const w = 2 * radius2 + 1;
  return (T, S, start, stop, step) => {
    if (!((stop -= step) >= start)) return;
    let sum = radius2 * S[start];
    const s2 = step * radius2;
    for (let i = start, j = start + s2; i < j; i += step) {
      sum += S[Math.min(stop, i)];
    }
    for (let i = start, j = stop; i <= j; i += step) {
      sum += S[Math.min(stop, i + s2)];
      T[i] = sum / w;
      sum -= S[Math.max(start, i - s2)];
    }
  };
}
var array = Array.prototype;
var slice = array.slice;
var e10 = Math.sqrt(50);
var e5 = Math.sqrt(10);
var e2 = Math.sqrt(2);
function range(start, stop, step) {
  start = +start, stop = +stop, step = (n = arguments.length) < 2 ? (stop = start, start = 0, 1) : n < 3 ? 1 : +step;
  var i = -1, n = Math.max(0, Math.ceil((stop - start) / step)) | 0, range2 = new Array(n);
  while (++i < n) {
    range2[i] = start + i * step;
  }
  return range2;
}
var shuffle = shuffler(Math.random);
function shuffler(random) {
  return function shuffle2(array4, i0 = 0, i1 = array4.length) {
    let m = i1 - (i0 = +i0);
    while (m) {
      const i = random() * m-- | 0, t = array4[m + i0];
      array4[m + i0] = array4[i + i0];
      array4[i + i0] = t;
    }
    return array4;
  };
}

// node_modules/d3-selection/dist/d3-selection.mjs
var xhtml = "http://www.w3.org/1999/xhtml";
var namespaces = {
  svg: "http://www.w3.org/2000/svg",
  xhtml,
  xlink: "http://www.w3.org/1999/xlink",
  xml: "http://www.w3.org/XML/1998/namespace",
  xmlns: "http://www.w3.org/2000/xmlns/"
};
function namespace(name) {
  var prefix = name += "", i = prefix.indexOf(":");
  if (i >= 0 && (prefix = name.slice(0, i)) !== "xmlns") name = name.slice(i + 1);
  return namespaces.hasOwnProperty(prefix) ? { space: namespaces[prefix], local: name } : name;
}
function creatorInherit(name) {
  return function() {
    var document2 = this.ownerDocument, uri = this.namespaceURI;
    return uri === xhtml && document2.documentElement.namespaceURI === xhtml ? document2.createElement(name) : document2.createElementNS(uri, name);
  };
}
function creatorFixed(fullname) {
  return function() {
    return this.ownerDocument.createElementNS(fullname.space, fullname.local);
  };
}
function creator(name) {
  var fullname = namespace(name);
  return (fullname.local ? creatorFixed : creatorInherit)(fullname);
}
function none() {
}
function selector(selector2) {
  return selector2 == null ? none : function() {
    return this.querySelector(selector2);
  };
}
function selection_select(select2) {
  if (typeof select2 !== "function") select2 = selector(select2);
  for (var groups = this._groups, m = groups.length, subgroups = new Array(m), j = 0; j < m; ++j) {
    for (var group = groups[j], n = group.length, subgroup = subgroups[j] = new Array(n), node, subnode, i = 0; i < n; ++i) {
      if ((node = group[i]) && (subnode = select2.call(node, node.__data__, i, group))) {
        if ("__data__" in node) subnode.__data__ = node.__data__;
        subgroup[i] = subnode;
      }
    }
  }
  return new Selection(subgroups, this._parents);
}
function array2(x2) {
  return x2 == null ? [] : Array.isArray(x2) ? x2 : Array.from(x2);
}
function empty() {
  return [];
}
function selectorAll(selector2) {
  return selector2 == null ? empty : function() {
    return this.querySelectorAll(selector2);
  };
}
function arrayAll(select2) {
  return function() {
    return array2(select2.apply(this, arguments));
  };
}
function selection_selectAll(select2) {
  if (typeof select2 === "function") select2 = arrayAll(select2);
  else select2 = selectorAll(select2);
  for (var groups = this._groups, m = groups.length, subgroups = [], parents = [], j = 0; j < m; ++j) {
    for (var group = groups[j], n = group.length, node, i = 0; i < n; ++i) {
      if (node = group[i]) {
        subgroups.push(select2.call(node, node.__data__, i, group));
        parents.push(node);
      }
    }
  }
  return new Selection(subgroups, parents);
}
function matcher(selector2) {
  return function() {
    return this.matches(selector2);
  };
}
function childMatcher(selector2) {
  return function(node) {
    return node.matches(selector2);
  };
}
var find = Array.prototype.find;
function childFind(match) {
  return function() {
    return find.call(this.children, match);
  };
}
function childFirst() {
  return this.firstElementChild;
}
function selection_selectChild(match) {
  return this.select(match == null ? childFirst : childFind(typeof match === "function" ? match : childMatcher(match)));
}
var filter = Array.prototype.filter;
function children() {
  return Array.from(this.children);
}
function childrenFilter(match) {
  return function() {
    return filter.call(this.children, match);
  };
}
function selection_selectChildren(match) {
  return this.selectAll(match == null ? children : childrenFilter(typeof match === "function" ? match : childMatcher(match)));
}
function selection_filter(match) {
  if (typeof match !== "function") match = matcher(match);
  for (var groups = this._groups, m = groups.length, subgroups = new Array(m), j = 0; j < m; ++j) {
    for (var group = groups[j], n = group.length, subgroup = subgroups[j] = [], node, i = 0; i < n; ++i) {
      if ((node = group[i]) && match.call(node, node.__data__, i, group)) {
        subgroup.push(node);
      }
    }
  }
  return new Selection(subgroups, this._parents);
}
function sparse(update2) {
  return new Array(update2.length);
}
function selection_enter() {
  return new Selection(this._enter || this._groups.map(sparse), this._parents);
}
function EnterNode(parent, datum2) {
  this.ownerDocument = parent.ownerDocument;
  this.namespaceURI = parent.namespaceURI;
  this._next = null;
  this._parent = parent;
  this.__data__ = datum2;
}
EnterNode.prototype = {
  constructor: EnterNode,
  appendChild: function(child) {
    return this._parent.insertBefore(child, this._next);
  },
  insertBefore: function(child, next) {
    return this._parent.insertBefore(child, next);
  },
  querySelector: function(selector2) {
    return this._parent.querySelector(selector2);
  },
  querySelectorAll: function(selector2) {
    return this._parent.querySelectorAll(selector2);
  }
};
function constant(x2) {
  return function() {
    return x2;
  };
}
function bindIndex(parent, group, enter, update2, exit, data) {
  var i = 0, node, groupLength = group.length, dataLength = data.length;
  for (; i < dataLength; ++i) {
    if (node = group[i]) {
      node.__data__ = data[i];
      update2[i] = node;
    } else {
      enter[i] = new EnterNode(parent, data[i]);
    }
  }
  for (; i < groupLength; ++i) {
    if (node = group[i]) {
      exit[i] = node;
    }
  }
}
function bindKey(parent, group, enter, update2, exit, data, key2) {
  var i, node, nodeByKeyValue = /* @__PURE__ */ new Map(), groupLength = group.length, dataLength = data.length, keyValues = new Array(groupLength), keyValue;
  for (i = 0; i < groupLength; ++i) {
    if (node = group[i]) {
      keyValues[i] = keyValue = key2.call(node, node.__data__, i, group) + "";
      if (nodeByKeyValue.has(keyValue)) {
        exit[i] = node;
      } else {
        nodeByKeyValue.set(keyValue, node);
      }
    }
  }
  for (i = 0; i < dataLength; ++i) {
    keyValue = key2.call(parent, data[i], i, data) + "";
    if (node = nodeByKeyValue.get(keyValue)) {
      update2[i] = node;
      node.__data__ = data[i];
      nodeByKeyValue.delete(keyValue);
    } else {
      enter[i] = new EnterNode(parent, data[i]);
    }
  }
  for (i = 0; i < groupLength; ++i) {
    if ((node = group[i]) && nodeByKeyValue.get(keyValues[i]) === node) {
      exit[i] = node;
    }
  }
}
function datum(node) {
  return node.__data__;
}
function selection_data(value, key2) {
  if (!arguments.length) return Array.from(this, datum);
  var bind = key2 ? bindKey : bindIndex, parents = this._parents, groups = this._groups;
  if (typeof value !== "function") value = constant(value);
  for (var m = groups.length, update2 = new Array(m), enter = new Array(m), exit = new Array(m), j = 0; j < m; ++j) {
    var parent = parents[j], group = groups[j], groupLength = group.length, data = arraylike(value.call(parent, parent && parent.__data__, j, parents)), dataLength = data.length, enterGroup = enter[j] = new Array(dataLength), updateGroup = update2[j] = new Array(dataLength), exitGroup = exit[j] = new Array(groupLength);
    bind(parent, group, enterGroup, updateGroup, exitGroup, data, key2);
    for (var i0 = 0, i1 = 0, previous, next; i0 < dataLength; ++i0) {
      if (previous = enterGroup[i0]) {
        if (i0 >= i1) i1 = i0 + 1;
        while (!(next = updateGroup[i1]) && ++i1 < dataLength) ;
        previous._next = next || null;
      }
    }
  }
  update2 = new Selection(update2, parents);
  update2._enter = enter;
  update2._exit = exit;
  return update2;
}
function arraylike(data) {
  return typeof data === "object" && "length" in data ? data : Array.from(data);
}
function selection_exit() {
  return new Selection(this._exit || this._groups.map(sparse), this._parents);
}
function selection_join(onenter, onupdate, onexit) {
  var enter = this.enter(), update2 = this, exit = this.exit();
  if (typeof onenter === "function") {
    enter = onenter(enter);
    if (enter) enter = enter.selection();
  } else {
    enter = enter.append(onenter + "");
  }
  if (onupdate != null) {
    update2 = onupdate(update2);
    if (update2) update2 = update2.selection();
  }
  if (onexit == null) exit.remove();
  else onexit(exit);
  return enter && update2 ? enter.merge(update2).order() : update2;
}
function selection_merge(context) {
  var selection2 = context.selection ? context.selection() : context;
  for (var groups0 = this._groups, groups1 = selection2._groups, m0 = groups0.length, m1 = groups1.length, m = Math.min(m0, m1), merges = new Array(m0), j = 0; j < m; ++j) {
    for (var group0 = groups0[j], group1 = groups1[j], n = group0.length, merge = merges[j] = new Array(n), node, i = 0; i < n; ++i) {
      if (node = group0[i] || group1[i]) {
        merge[i] = node;
      }
    }
  }
  for (; j < m0; ++j) {
    merges[j] = groups0[j];
  }
  return new Selection(merges, this._parents);
}
function selection_order() {
  for (var groups = this._groups, j = -1, m = groups.length; ++j < m; ) {
    for (var group = groups[j], i = group.length - 1, next = group[i], node; --i >= 0; ) {
      if (node = group[i]) {
        if (next && node.compareDocumentPosition(next) ^ 4) next.parentNode.insertBefore(node, next);
        next = node;
      }
    }
  }
  return this;
}
function selection_sort(compare) {
  if (!compare) compare = ascending2;
  function compareNode(a2, b) {
    return a2 && b ? compare(a2.__data__, b.__data__) : !a2 - !b;
  }
  for (var groups = this._groups, m = groups.length, sortgroups = new Array(m), j = 0; j < m; ++j) {
    for (var group = groups[j], n = group.length, sortgroup = sortgroups[j] = new Array(n), node, i = 0; i < n; ++i) {
      if (node = group[i]) {
        sortgroup[i] = node;
      }
    }
    sortgroup.sort(compareNode);
  }
  return new Selection(sortgroups, this._parents).order();
}
function ascending2(a2, b) {
  return a2 < b ? -1 : a2 > b ? 1 : a2 >= b ? 0 : NaN;
}
function selection_call() {
  var callback = arguments[0];
  arguments[0] = this;
  callback.apply(null, arguments);
  return this;
}
function selection_nodes() {
  return Array.from(this);
}
function selection_node() {
  for (var groups = this._groups, j = 0, m = groups.length; j < m; ++j) {
    for (var group = groups[j], i = 0, n = group.length; i < n; ++i) {
      var node = group[i];
      if (node) return node;
    }
  }
  return null;
}
function selection_size() {
  let size = 0;
  for (const node of this) ++size;
  return size;
}
function selection_empty() {
  return !this.node();
}
function selection_each(callback) {
  for (var groups = this._groups, j = 0, m = groups.length; j < m; ++j) {
    for (var group = groups[j], i = 0, n = group.length, node; i < n; ++i) {
      if (node = group[i]) callback.call(node, node.__data__, i, group);
    }
  }
  return this;
}
function attrRemove(name) {
  return function() {
    this.removeAttribute(name);
  };
}
function attrRemoveNS(fullname) {
  return function() {
    this.removeAttributeNS(fullname.space, fullname.local);
  };
}
function attrConstant(name, value) {
  return function() {
    this.setAttribute(name, value);
  };
}
function attrConstantNS(fullname, value) {
  return function() {
    this.setAttributeNS(fullname.space, fullname.local, value);
  };
}
function attrFunction(name, value) {
  return function() {
    var v = value.apply(this, arguments);
    if (v == null) this.removeAttribute(name);
    else this.setAttribute(name, v);
  };
}
function attrFunctionNS(fullname, value) {
  return function() {
    var v = value.apply(this, arguments);
    if (v == null) this.removeAttributeNS(fullname.space, fullname.local);
    else this.setAttributeNS(fullname.space, fullname.local, v);
  };
}
function selection_attr(name, value) {
  var fullname = namespace(name);
  if (arguments.length < 2) {
    var node = this.node();
    return fullname.local ? node.getAttributeNS(fullname.space, fullname.local) : node.getAttribute(fullname);
  }
  return this.each((value == null ? fullname.local ? attrRemoveNS : attrRemove : typeof value === "function" ? fullname.local ? attrFunctionNS : attrFunction : fullname.local ? attrConstantNS : attrConstant)(fullname, value));
}
function defaultView(node) {
  return node.ownerDocument && node.ownerDocument.defaultView || node.document && node || node.defaultView;
}
function styleRemove(name) {
  return function() {
    this.style.removeProperty(name);
  };
}
function styleConstant(name, value, priority) {
  return function() {
    this.style.setProperty(name, value, priority);
  };
}
function styleFunction(name, value, priority) {
  return function() {
    var v = value.apply(this, arguments);
    if (v == null) this.style.removeProperty(name);
    else this.style.setProperty(name, v, priority);
  };
}
function selection_style(name, value, priority) {
  return arguments.length > 1 ? this.each((value == null ? styleRemove : typeof value === "function" ? styleFunction : styleConstant)(name, value, priority == null ? "" : priority)) : styleValue(this.node(), name);
}
function styleValue(node, name) {
  return node.style.getPropertyValue(name) || defaultView(node).getComputedStyle(node, null).getPropertyValue(name);
}
function propertyRemove(name) {
  return function() {
    delete this[name];
  };
}
function propertyConstant(name, value) {
  return function() {
    this[name] = value;
  };
}
function propertyFunction(name, value) {
  return function() {
    var v = value.apply(this, arguments);
    if (v == null) delete this[name];
    else this[name] = v;
  };
}
function selection_property(name, value) {
  return arguments.length > 1 ? this.each((value == null ? propertyRemove : typeof value === "function" ? propertyFunction : propertyConstant)(name, value)) : this.node()[name];
}
function classArray(string) {
  return string.trim().split(/^|\s+/);
}
function classList(node) {
  return node.classList || new ClassList(node);
}
function ClassList(node) {
  this._node = node;
  this._names = classArray(node.getAttribute("class") || "");
}
ClassList.prototype = {
  add: function(name) {
    var i = this._names.indexOf(name);
    if (i < 0) {
      this._names.push(name);
      this._node.setAttribute("class", this._names.join(" "));
    }
  },
  remove: function(name) {
    var i = this._names.indexOf(name);
    if (i >= 0) {
      this._names.splice(i, 1);
      this._node.setAttribute("class", this._names.join(" "));
    }
  },
  contains: function(name) {
    return this._names.indexOf(name) >= 0;
  }
};
function classedAdd(node, names) {
  var list = classList(node), i = -1, n = names.length;
  while (++i < n) list.add(names[i]);
}
function classedRemove(node, names) {
  var list = classList(node), i = -1, n = names.length;
  while (++i < n) list.remove(names[i]);
}
function classedTrue(names) {
  return function() {
    classedAdd(this, names);
  };
}
function classedFalse(names) {
  return function() {
    classedRemove(this, names);
  };
}
function classedFunction(names, value) {
  return function() {
    (value.apply(this, arguments) ? classedAdd : classedRemove)(this, names);
  };
}
function selection_classed(name, value) {
  var names = classArray(name + "");
  if (arguments.length < 2) {
    var list = classList(this.node()), i = -1, n = names.length;
    while (++i < n) if (!list.contains(names[i])) return false;
    return true;
  }
  return this.each((typeof value === "function" ? classedFunction : value ? classedTrue : classedFalse)(names, value));
}
function textRemove() {
  this.textContent = "";
}
function textConstant(value) {
  return function() {
    this.textContent = value;
  };
}
function textFunction(value) {
  return function() {
    var v = value.apply(this, arguments);
    this.textContent = v == null ? "" : v;
  };
}
function selection_text(value) {
  return arguments.length ? this.each(value == null ? textRemove : (typeof value === "function" ? textFunction : textConstant)(value)) : this.node().textContent;
}
function htmlRemove() {
  this.innerHTML = "";
}
function htmlConstant(value) {
  return function() {
    this.innerHTML = value;
  };
}
function htmlFunction(value) {
  return function() {
    var v = value.apply(this, arguments);
    this.innerHTML = v == null ? "" : v;
  };
}
function selection_html(value) {
  return arguments.length ? this.each(value == null ? htmlRemove : (typeof value === "function" ? htmlFunction : htmlConstant)(value)) : this.node().innerHTML;
}
function raise() {
  if (this.nextSibling) this.parentNode.appendChild(this);
}
function selection_raise() {
  return this.each(raise);
}
function lower() {
  if (this.previousSibling) this.parentNode.insertBefore(this, this.parentNode.firstChild);
}
function selection_lower() {
  return this.each(lower);
}
function selection_append(name) {
  var create = typeof name === "function" ? name : creator(name);
  return this.select(function() {
    return this.appendChild(create.apply(this, arguments));
  });
}
function constantNull() {
  return null;
}
function selection_insert(name, before) {
  var create = typeof name === "function" ? name : creator(name), select2 = before == null ? constantNull : typeof before === "function" ? before : selector(before);
  return this.select(function() {
    return this.insertBefore(create.apply(this, arguments), select2.apply(this, arguments) || null);
  });
}
function remove() {
  var parent = this.parentNode;
  if (parent) parent.removeChild(this);
}
function selection_remove() {
  return this.each(remove);
}
function selection_cloneShallow() {
  var clone = this.cloneNode(false), parent = this.parentNode;
  return parent ? parent.insertBefore(clone, this.nextSibling) : clone;
}
function selection_cloneDeep() {
  var clone = this.cloneNode(true), parent = this.parentNode;
  return parent ? parent.insertBefore(clone, this.nextSibling) : clone;
}
function selection_clone(deep) {
  return this.select(deep ? selection_cloneDeep : selection_cloneShallow);
}
function selection_datum(value) {
  return arguments.length ? this.property("__data__", value) : this.node().__data__;
}
function contextListener(listener) {
  return function(event) {
    listener.call(this, event, this.__data__);
  };
}
function parseTypenames(typenames) {
  return typenames.trim().split(/^|\s+/).map(function(t) {
    var name = "", i = t.indexOf(".");
    if (i >= 0) name = t.slice(i + 1), t = t.slice(0, i);
    return { type: t, name };
  });
}
function onRemove(typename) {
  return function() {
    var on = this.__on;
    if (!on) return;
    for (var j = 0, i = -1, m = on.length, o; j < m; ++j) {
      if (o = on[j], (!typename.type || o.type === typename.type) && o.name === typename.name) {
        this.removeEventListener(o.type, o.listener, o.options);
      } else {
        on[++i] = o;
      }
    }
    if (++i) on.length = i;
    else delete this.__on;
  };
}
function onAdd(typename, value, options) {
  return function() {
    var on = this.__on, o, listener = contextListener(value);
    if (on) for (var j = 0, m = on.length; j < m; ++j) {
      if ((o = on[j]).type === typename.type && o.name === typename.name) {
        this.removeEventListener(o.type, o.listener, o.options);
        this.addEventListener(o.type, o.listener = listener, o.options = options);
        o.value = value;
        return;
      }
    }
    this.addEventListener(typename.type, listener, options);
    o = { type: typename.type, name: typename.name, value, listener, options };
    if (!on) this.__on = [o];
    else on.push(o);
  };
}
function selection_on(typename, value, options) {
  var typenames = parseTypenames(typename + ""), i, n = typenames.length, t;
  if (arguments.length < 2) {
    var on = this.node().__on;
    if (on) for (var j = 0, m = on.length, o; j < m; ++j) {
      for (i = 0, o = on[j]; i < n; ++i) {
        if ((t = typenames[i]).type === o.type && t.name === o.name) {
          return o.value;
        }
      }
    }
    return;
  }
  on = value ? onAdd : onRemove;
  for (i = 0; i < n; ++i) this.each(on(typenames[i], value, options));
  return this;
}
function dispatchEvent(node, type, params) {
  var window2 = defaultView(node), event = window2.CustomEvent;
  if (typeof event === "function") {
    event = new event(type, params);
  } else {
    event = window2.document.createEvent("Event");
    if (params) event.initEvent(type, params.bubbles, params.cancelable), event.detail = params.detail;
    else event.initEvent(type, false, false);
  }
  node.dispatchEvent(event);
}
function dispatchConstant(type, params) {
  return function() {
    return dispatchEvent(this, type, params);
  };
}
function dispatchFunction(type, params) {
  return function() {
    return dispatchEvent(this, type, params.apply(this, arguments));
  };
}
function selection_dispatch(type, params) {
  return this.each((typeof params === "function" ? dispatchFunction : dispatchConstant)(type, params));
}
function* selection_iterator() {
  for (var groups = this._groups, j = 0, m = groups.length; j < m; ++j) {
    for (var group = groups[j], i = 0, n = group.length, node; i < n; ++i) {
      if (node = group[i]) yield node;
    }
  }
}
var root = [null];
function Selection(groups, parents) {
  this._groups = groups;
  this._parents = parents;
}
function selection() {
  return new Selection([[document.documentElement]], root);
}
function selection_selection() {
  return this;
}
Selection.prototype = selection.prototype = {
  constructor: Selection,
  select: selection_select,
  selectAll: selection_selectAll,
  selectChild: selection_selectChild,
  selectChildren: selection_selectChildren,
  filter: selection_filter,
  data: selection_data,
  enter: selection_enter,
  exit: selection_exit,
  join: selection_join,
  merge: selection_merge,
  selection: selection_selection,
  order: selection_order,
  sort: selection_sort,
  call: selection_call,
  nodes: selection_nodes,
  node: selection_node,
  size: selection_size,
  empty: selection_empty,
  each: selection_each,
  attr: selection_attr,
  style: selection_style,
  property: selection_property,
  classed: selection_classed,
  text: selection_text,
  html: selection_html,
  raise: selection_raise,
  lower: selection_lower,
  append: selection_append,
  insert: selection_insert,
  remove: selection_remove,
  clone: selection_clone,
  datum: selection_datum,
  on: selection_on,
  dispatch: selection_dispatch,
  [Symbol.iterator]: selection_iterator
};
function select(selector2) {
  return typeof selector2 === "string" ? new Selection([[document.querySelector(selector2)]], [document.documentElement]) : new Selection([[selector2]], root);
}
var nextId = 0;
function local() {
  return new Local();
}
function Local() {
  this._ = "@" + (++nextId).toString(36);
}
Local.prototype = local.prototype = {
  constructor: Local,
  get: function(node) {
    var id = this._;
    while (!(id in node)) if (!(node = node.parentNode)) return;
    return node[id];
  },
  set: function(node, value) {
    return node[this._] = value;
  },
  remove: function(node) {
    return this._ in node && delete node[this._];
  },
  toString: function() {
    return this._;
  }
};
function sourceEvent(event) {
  let sourceEvent2;
  while (sourceEvent2 = event.sourceEvent) event = sourceEvent2;
  return event;
}
function pointer(event, node) {
  event = sourceEvent(event);
  if (node === void 0) node = event.currentTarget;
  if (node) {
    var svg2 = node.ownerSVGElement || node;
    if (svg2.createSVGPoint) {
      var point3 = svg2.createSVGPoint();
      point3.x = event.clientX, point3.y = event.clientY;
      point3 = point3.matrixTransform(node.getScreenCTM().inverse());
      return [point3.x, point3.y];
    }
    if (node.getBoundingClientRect) {
      var rect = node.getBoundingClientRect();
      return [event.clientX - rect.left - node.clientLeft, event.clientY - rect.top - node.clientTop];
    }
  }
  return [event.pageX, event.pageY];
}

// node_modules/d3-timer/dist/d3-timer.mjs
var frame = 0;
var timeout$1 = 0;
var interval$1 = 0;
var pokeDelay = 1e3;
var taskHead;
var taskTail;
var clockLast = 0;
var clockNow = 0;
var clockSkew = 0;
var clock = typeof performance === "object" && performance.now ? performance : Date;
var setFrame = typeof window === "object" && window.requestAnimationFrame ? window.requestAnimationFrame.bind(window) : function(f) {
  setTimeout(f, 17);
};
function now() {
  return clockNow || (setFrame(clearNow), clockNow = clock.now() + clockSkew);
}
function clearNow() {
  clockNow = 0;
}
function Timer() {
  this._call = this._time = this._next = null;
}
Timer.prototype = timer.prototype = {
  constructor: Timer,
  restart: function(callback, delay, time) {
    if (typeof callback !== "function") throw new TypeError("callback is not a function");
    time = (time == null ? now() : +time) + (delay == null ? 0 : +delay);
    if (!this._next && taskTail !== this) {
      if (taskTail) taskTail._next = this;
      else taskHead = this;
      taskTail = this;
    }
    this._call = callback;
    this._time = time;
    sleep();
  },
  stop: function() {
    if (this._call) {
      this._call = null;
      this._time = Infinity;
      sleep();
    }
  }
};
function timer(callback, delay, time) {
  var t = new Timer();
  t.restart(callback, delay, time);
  return t;
}
function timerFlush() {
  now();
  ++frame;
  var t = taskHead, e;
  while (t) {
    if ((e = clockNow - t._time) >= 0) t._call.call(void 0, e);
    t = t._next;
  }
  --frame;
}
function wake() {
  clockNow = (clockLast = clock.now()) + clockSkew;
  frame = timeout$1 = 0;
  try {
    timerFlush();
  } finally {
    frame = 0;
    nap();
    clockNow = 0;
  }
}
function poke() {
  var now2 = clock.now(), delay = now2 - clockLast;
  if (delay > pokeDelay) clockSkew -= delay, clockLast = now2;
}
function nap() {
  var t0, t1 = taskHead, t2, time = Infinity;
  while (t1) {
    if (t1._call) {
      if (time > t1._time) time = t1._time;
      t0 = t1, t1 = t1._next;
    } else {
      t2 = t1._next, t1._next = null;
      t1 = t0 ? t0._next = t2 : taskHead = t2;
    }
  }
  taskTail = t0;
  sleep(time);
}
function sleep(time) {
  if (frame) return;
  if (timeout$1) timeout$1 = clearTimeout(timeout$1);
  var delay = time - clockNow;
  if (delay > 24) {
    if (time < Infinity) timeout$1 = setTimeout(wake, Math.ceil(time - clock.now() - clockSkew) + 1);
    if (interval$1) interval$1 = clearInterval(interval$1);
  } else {
    if (!interval$1) clockLast = clock.now(), interval$1 = setInterval(poke, pokeDelay);
    frame = 1, setFrame(wake);
  }
}

// node_modules/d3-path/dist/d3-path.mjs
var pi = Math.PI;
var tau = 2 * pi;
var epsilon = 1e-6;
var tauEpsilon = tau - epsilon;
function append(strings) {
  this._ += strings[0];
  for (let i = 1, n = strings.length; i < n; ++i) {
    this._ += arguments[i] + strings[i];
  }
}
function appendRound(digits) {
  let d = Math.floor(digits);
  if (!(d >= 0)) throw new Error(`invalid digits: ${digits}`);
  if (d > 15) return append;
  const k2 = 10 ** d;
  return function(strings) {
    this._ += strings[0];
    for (let i = 1, n = strings.length; i < n; ++i) {
      this._ += Math.round(arguments[i] * k2) / k2 + strings[i];
    }
  };
}
function equal(x0, y0, x1, y1) {
  return x0 === x1 && y0 === y1;
}
function equalRound(digits) {
  const d = Math.floor(digits);
  if (!(d <= 15)) return equal;
  const k2 = 10 ** d;
  const r = function(value) {
    return Math.round(value * k2);
  };
  return function(x0, y0, x1, y1) {
    return r(x0) === r(x1) && r(y0) === r(y1);
  };
}
var Path = class {
  constructor(digits) {
    this._x0 = this._y0 = // start of current subpath
    this._x1 = this._y1 = null;
    this._ = "";
    this._append = digits == null ? append : appendRound(digits);
    this._equal = digits == null ? equal : equalRound(digits);
  }
  moveTo(x2, y2) {
    this._append`M${this._x0 = this._x1 = +x2},${this._y0 = this._y1 = +y2}`;
  }
  closePath() {
    if (this._x1 !== null) {
      this._x1 = this._x0, this._y1 = this._y0;
      this._append`Z`;
    }
  }
  lineTo(x2, y2) {
    this._append`L${this._x1 = +x2},${this._y1 = +y2}`;
  }
  quadraticCurveTo(x1, y1, x2, y2) {
    this._append`Q${+x1},${+y1},${this._x1 = +x2},${this._y1 = +y2}`;
  }
  bezierCurveTo(x1, y1, x2, y2, x3, y3) {
    this._append`C${+x1},${+y1},${+x2},${+y2},${this._x1 = +x3},${this._y1 = +y3}`;
  }
  arcTo(x1, y1, x2, y2, r) {
    x1 = +x1, y1 = +y1, x2 = +x2, y2 = +y2, r = +r;
    if (r < 0) throw new Error(`negative radius: ${r}`);
    let x0 = this._x1, y0 = this._y1, x21 = x2 - x1, y21 = y2 - y1, x01 = x0 - x1, y01 = y0 - y1, l01_2 = x01 * x01 + y01 * y01;
    if (this._x1 === null) {
      this._append`M${this._x1 = x1},${this._y1 = y1}`;
    } else if (!(l01_2 > epsilon)) ;
    else if (!(Math.abs(y01 * x21 - y21 * x01) > epsilon) || !r) {
      this._append`L${this._x1 = x1},${this._y1 = y1}`;
    } else {
      let x20 = x2 - x0, y20 = y2 - y0, l21_2 = x21 * x21 + y21 * y21, l20_2 = x20 * x20 + y20 * y20, l21 = Math.sqrt(l21_2), l01 = Math.sqrt(l01_2), l = r * Math.tan((pi - Math.acos((l21_2 + l01_2 - l20_2) / (2 * l21 * l01))) / 2), t01 = l / l01, t21 = l / l21;
      if (Math.abs(t01 - 1) > epsilon) {
        this._append`L${x1 + t01 * x01},${y1 + t01 * y01}`;
      }
      this._append`A${r},${r},0,0,${+(y01 * x20 > x01 * y20)},${this._x1 = x1 + t21 * x21},${this._y1 = y1 + t21 * y21}`;
    }
  }
  arc(x2, y2, r, a0, a1, ccw) {
    x2 = +x2, y2 = +y2, r = +r, ccw = !!ccw;
    if (r < 0) throw new Error(`negative radius: ${r}`);
    let dx = r * Math.cos(a0), dy = r * Math.sin(a0), x0 = x2 + dx, y0 = y2 + dy, cw = 1 ^ ccw, da = ccw ? a0 - a1 : a1 - a0;
    if (this._x1 === null) {
      this._append`M${x0},${y0}`;
    } else if (Math.abs(this._x1 - x0) > epsilon || Math.abs(this._y1 - y0) > epsilon) {
      this._append`L${x0},${y0}`;
    }
    if (!r) return;
    if (da < 0) da = da % tau + tau;
    if (da > tauEpsilon) {
      this._append`A${r},${r},0,1,${cw},${x2 - dx},${y2 - dy}A${r},${r},0,1,${cw},${this._x1 = x0},${this._y1 = y0}`;
    } else if (da > epsilon) {
      const x1 = x2 + r * Math.cos(a1);
      const y1 = y2 + r * Math.sin(a1);
      if (da >= pi && this._equal(x0, y0, x1, y1)) {
        da /= 2;
        let a00 = a0 + da;
        this._append`A${r},${r},0,${+(da >= pi)},${cw},${x2 + r * Math.cos(a00)},${y2 + r * Math.sin(a00)}`;
      }
      this._append`A${r},${r},0,${+(da >= pi)},${cw},${this._x1 = x1},${this._y1 = y1}`;
    }
  }
  rect(x2, y2, w, h) {
    this._append`M${this._x0 = this._x1 = +x2},${this._y0 = this._y1 = +y2}h${w = +w}v${+h}h${-w}Z`;
  }
  toString() {
    return this._;
  }
};
function path() {
  return new Path();
}
path.prototype = Path.prototype;

// node_modules/d3-shape/dist/d3-shape.mjs
function constant2(x2) {
  return function constant3() {
    return x2;
  };
}
var cos = Math.cos;
var sin = Math.sin;
var sqrt = Math.sqrt;
var epsilon2 = 1e-12;
var pi2 = Math.PI;
var halfPi = pi2 / 2;
var tau2 = 2 * pi2;
function withPath(shape) {
  let digits = 3;
  shape.digits = function(_) {
    if (!arguments.length) return digits;
    if (_ == null) {
      digits = null;
    } else {
      const d = Math.floor(_);
      if (!(d >= 0)) throw new RangeError(`invalid digits: ${_}`);
      digits = d;
    }
    return shape;
  };
  return () => new Path(digits);
}
var slice2 = Array.prototype.slice;
function array3(x2) {
  return typeof x2 === "object" && "length" in x2 ? x2 : Array.from(x2);
}
function Linear(context) {
  this._context = context;
}
Linear.prototype = {
  areaStart: function() {
    this._line = 0;
  },
  areaEnd: function() {
    this._line = NaN;
  },
  lineStart: function() {
    this._point = 0;
  },
  lineEnd: function() {
    if (this._line || this._line !== 0 && this._point === 1) this._context.closePath();
    this._line = 1 - this._line;
  },
  point: function(x2, y2) {
    x2 = +x2, y2 = +y2;
    switch (this._point) {
      case 0:
        this._point = 1;
        this._line ? this._context.lineTo(x2, y2) : this._context.moveTo(x2, y2);
        break;
      case 1:
        this._point = 2;
      // falls through
      default:
        this._context.lineTo(x2, y2);
        break;
    }
  }
};
function curveLinear(context) {
  return new Linear(context);
}
function x(p) {
  return p[0];
}
function y(p) {
  return p[1];
}
function line(x$1, y$1) {
  var defined = constant2(true), context = null, curve = curveLinear, output = null, path2 = withPath(line3);
  x$1 = typeof x$1 === "function" ? x$1 : x$1 === void 0 ? x : constant2(x$1);
  y$1 = typeof y$1 === "function" ? y$1 : y$1 === void 0 ? y : constant2(y$1);
  function line3(data) {
    var i, n = (data = array3(data)).length, d, defined0 = false, buffer;
    if (context == null) output = curve(buffer = path2());
    for (i = 0; i <= n; ++i) {
      if (!(i < n && defined(d = data[i], i, data)) === defined0) {
        if (defined0 = !defined0) output.lineStart();
        else output.lineEnd();
      }
      if (defined0) output.point(+x$1(d, i, data), +y$1(d, i, data));
    }
    if (buffer) return output = null, buffer + "" || null;
  }
  line3.x = function(_) {
    return arguments.length ? (x$1 = typeof _ === "function" ? _ : constant2(+_), line3) : x$1;
  };
  line3.y = function(_) {
    return arguments.length ? (y$1 = typeof _ === "function" ? _ : constant2(+_), line3) : y$1;
  };
  line3.defined = function(_) {
    return arguments.length ? (defined = typeof _ === "function" ? _ : constant2(!!_), line3) : defined;
  };
  line3.curve = function(_) {
    return arguments.length ? (curve = _, context != null && (output = curve(context)), line3) : curve;
  };
  line3.context = function(_) {
    return arguments.length ? (_ == null ? context = output = null : output = curve(context = _), line3) : context;
  };
  return line3;
}
var curveRadialLinear = curveRadial(curveLinear);
function Radial(curve) {
  this._curve = curve;
}
Radial.prototype = {
  areaStart: function() {
    this._curve.areaStart();
  },
  areaEnd: function() {
    this._curve.areaEnd();
  },
  lineStart: function() {
    this._curve.lineStart();
  },
  lineEnd: function() {
    this._curve.lineEnd();
  },
  point: function(a2, r) {
    this._curve.point(r * Math.sin(a2), r * -Math.cos(a2));
  }
};
function curveRadial(curve) {
  function radial(context) {
    return new Radial(curve(context));
  }
  radial._curve = curve;
  return radial;
}
var sqrt3$2 = sqrt(3);
var tan30 = sqrt(1 / 3);
var tan30_2 = tan30 * 2;
var kr = sin(pi2 / 10) / sin(7 * pi2 / 10);
var kx = sin(tau2 / 10) * kr;
var ky = -cos(tau2 / 10) * kr;
var sqrt3$1 = sqrt(3);
var sqrt3 = sqrt(3);
var s = sqrt(3) / 2;
var k = 1 / sqrt(12);
var a = (k / 2 + 1) * 3;
function noop() {
}
function point$3(that, x2, y2) {
  that._context.bezierCurveTo(
    (2 * that._x0 + that._x1) / 3,
    (2 * that._y0 + that._y1) / 3,
    (that._x0 + 2 * that._x1) / 3,
    (that._y0 + 2 * that._y1) / 3,
    (that._x0 + 4 * that._x1 + x2) / 6,
    (that._y0 + 4 * that._y1 + y2) / 6
  );
}
function Basis(context) {
  this._context = context;
}
Basis.prototype = {
  areaStart: function() {
    this._line = 0;
  },
  areaEnd: function() {
    this._line = NaN;
  },
  lineStart: function() {
    this._x0 = this._x1 = this._y0 = this._y1 = NaN;
    this._point = 0;
  },
  lineEnd: function() {
    switch (this._point) {
      case 3:
        point$3(this, this._x1, this._y1);
      // falls through
      case 2:
        this._context.lineTo(this._x1, this._y1);
        break;
    }
    if (this._line || this._line !== 0 && this._point === 1) this._context.closePath();
    this._line = 1 - this._line;
  },
  point: function(x2, y2) {
    x2 = +x2, y2 = +y2;
    switch (this._point) {
      case 0:
        this._point = 1;
        this._line ? this._context.lineTo(x2, y2) : this._context.moveTo(x2, y2);
        break;
      case 1:
        this._point = 2;
        break;
      case 2:
        this._point = 3;
        this._context.lineTo((5 * this._x0 + this._x1) / 6, (5 * this._y0 + this._y1) / 6);
      // falls through
      default:
        point$3(this, x2, y2);
        break;
    }
    this._x0 = this._x1, this._x1 = x2;
    this._y0 = this._y1, this._y1 = y2;
  }
};
function BasisClosed(context) {
  this._context = context;
}
BasisClosed.prototype = {
  areaStart: noop,
  areaEnd: noop,
  lineStart: function() {
    this._x0 = this._x1 = this._x2 = this._x3 = this._x4 = this._y0 = this._y1 = this._y2 = this._y3 = this._y4 = NaN;
    this._point = 0;
  },
  lineEnd: function() {
    switch (this._point) {
      case 1: {
        this._context.moveTo(this._x2, this._y2);
        this._context.closePath();
        break;
      }
      case 2: {
        this._context.moveTo((this._x2 + 2 * this._x3) / 3, (this._y2 + 2 * this._y3) / 3);
        this._context.lineTo((this._x3 + 2 * this._x2) / 3, (this._y3 + 2 * this._y2) / 3);
        this._context.closePath();
        break;
      }
      case 3: {
        this.point(this._x2, this._y2);
        this.point(this._x3, this._y3);
        this.point(this._x4, this._y4);
        break;
      }
    }
  },
  point: function(x2, y2) {
    x2 = +x2, y2 = +y2;
    switch (this._point) {
      case 0:
        this._point = 1;
        this._x2 = x2, this._y2 = y2;
        break;
      case 1:
        this._point = 2;
        this._x3 = x2, this._y3 = y2;
        break;
      case 2:
        this._point = 3;
        this._x4 = x2, this._y4 = y2;
        this._context.moveTo((this._x0 + 4 * this._x1 + x2) / 6, (this._y0 + 4 * this._y1 + y2) / 6);
        break;
      default:
        point$3(this, x2, y2);
        break;
    }
    this._x0 = this._x1, this._x1 = x2;
    this._y0 = this._y1, this._y1 = y2;
  }
};
function BasisOpen(context) {
  this._context = context;
}
BasisOpen.prototype = {
  areaStart: function() {
    this._line = 0;
  },
  areaEnd: function() {
    this._line = NaN;
  },
  lineStart: function() {
    this._x0 = this._x1 = this._y0 = this._y1 = NaN;
    this._point = 0;
  },
  lineEnd: function() {
    if (this._line || this._line !== 0 && this._point === 3) this._context.closePath();
    this._line = 1 - this._line;
  },
  point: function(x2, y2) {
    x2 = +x2, y2 = +y2;
    switch (this._point) {
      case 0:
        this._point = 1;
        break;
      case 1:
        this._point = 2;
        break;
      case 2:
        this._point = 3;
        var x0 = (this._x0 + 4 * this._x1 + x2) / 6, y0 = (this._y0 + 4 * this._y1 + y2) / 6;
        this._line ? this._context.lineTo(x0, y0) : this._context.moveTo(x0, y0);
        break;
      case 3:
        this._point = 4;
      // falls through
      default:
        point$3(this, x2, y2);
        break;
    }
    this._x0 = this._x1, this._x1 = x2;
    this._y0 = this._y1, this._y1 = y2;
  }
};
function Bundle(context, beta) {
  this._basis = new Basis(context);
  this._beta = beta;
}
Bundle.prototype = {
  lineStart: function() {
    this._x = [];
    this._y = [];
    this._basis.lineStart();
  },
  lineEnd: function() {
    var x2 = this._x, y2 = this._y, j = x2.length - 1;
    if (j > 0) {
      var x0 = x2[0], y0 = y2[0], dx = x2[j] - x0, dy = y2[j] - y0, i = -1, t;
      while (++i <= j) {
        t = i / j;
        this._basis.point(
          this._beta * x2[i] + (1 - this._beta) * (x0 + t * dx),
          this._beta * y2[i] + (1 - this._beta) * (y0 + t * dy)
        );
      }
    }
    this._x = this._y = null;
    this._basis.lineEnd();
  },
  point: function(x2, y2) {
    this._x.push(+x2);
    this._y.push(+y2);
  }
};
var bundle = (function custom(beta) {
  function bundle2(context) {
    return beta === 1 ? new Basis(context) : new Bundle(context, beta);
  }
  bundle2.beta = function(beta2) {
    return custom(+beta2);
  };
  return bundle2;
})(0.85);
function point$2(that, x2, y2) {
  that._context.bezierCurveTo(
    that._x1 + that._k * (that._x2 - that._x0),
    that._y1 + that._k * (that._y2 - that._y0),
    that._x2 + that._k * (that._x1 - x2),
    that._y2 + that._k * (that._y1 - y2),
    that._x2,
    that._y2
  );
}
function Cardinal(context, tension) {
  this._context = context;
  this._k = (1 - tension) / 6;
}
Cardinal.prototype = {
  areaStart: function() {
    this._line = 0;
  },
  areaEnd: function() {
    this._line = NaN;
  },
  lineStart: function() {
    this._x0 = this._x1 = this._x2 = this._y0 = this._y1 = this._y2 = NaN;
    this._point = 0;
  },
  lineEnd: function() {
    switch (this._point) {
      case 2:
        this._context.lineTo(this._x2, this._y2);
        break;
      case 3:
        point$2(this, this._x1, this._y1);
        break;
    }
    if (this._line || this._line !== 0 && this._point === 1) this._context.closePath();
    this._line = 1 - this._line;
  },
  point: function(x2, y2) {
    x2 = +x2, y2 = +y2;
    switch (this._point) {
      case 0:
        this._point = 1;
        this._line ? this._context.lineTo(x2, y2) : this._context.moveTo(x2, y2);
        break;
      case 1:
        this._point = 2;
        this._x1 = x2, this._y1 = y2;
        break;
      case 2:
        this._point = 3;
      // falls through
      default:
        point$2(this, x2, y2);
        break;
    }
    this._x0 = this._x1, this._x1 = this._x2, this._x2 = x2;
    this._y0 = this._y1, this._y1 = this._y2, this._y2 = y2;
  }
};
var cardinal = (function custom2(tension) {
  function cardinal2(context) {
    return new Cardinal(context, tension);
  }
  cardinal2.tension = function(tension2) {
    return custom2(+tension2);
  };
  return cardinal2;
})(0);
function CardinalClosed(context, tension) {
  this._context = context;
  this._k = (1 - tension) / 6;
}
CardinalClosed.prototype = {
  areaStart: noop,
  areaEnd: noop,
  lineStart: function() {
    this._x0 = this._x1 = this._x2 = this._x3 = this._x4 = this._x5 = this._y0 = this._y1 = this._y2 = this._y3 = this._y4 = this._y5 = NaN;
    this._point = 0;
  },
  lineEnd: function() {
    switch (this._point) {
      case 1: {
        this._context.moveTo(this._x3, this._y3);
        this._context.closePath();
        break;
      }
      case 2: {
        this._context.lineTo(this._x3, this._y3);
        this._context.closePath();
        break;
      }
      case 3: {
        this.point(this._x3, this._y3);
        this.point(this._x4, this._y4);
        this.point(this._x5, this._y5);
        break;
      }
    }
  },
  point: function(x2, y2) {
    x2 = +x2, y2 = +y2;
    switch (this._point) {
      case 0:
        this._point = 1;
        this._x3 = x2, this._y3 = y2;
        break;
      case 1:
        this._point = 2;
        this._context.moveTo(this._x4 = x2, this._y4 = y2);
        break;
      case 2:
        this._point = 3;
        this._x5 = x2, this._y5 = y2;
        break;
      default:
        point$2(this, x2, y2);
        break;
    }
    this._x0 = this._x1, this._x1 = this._x2, this._x2 = x2;
    this._y0 = this._y1, this._y1 = this._y2, this._y2 = y2;
  }
};
var cardinalClosed = (function custom3(tension) {
  function cardinal2(context) {
    return new CardinalClosed(context, tension);
  }
  cardinal2.tension = function(tension2) {
    return custom3(+tension2);
  };
  return cardinal2;
})(0);
function CardinalOpen(context, tension) {
  this._context = context;
  this._k = (1 - tension) / 6;
}
CardinalOpen.prototype = {
  areaStart: function() {
    this._line = 0;
  },
  areaEnd: function() {
    this._line = NaN;
  },
  lineStart: function() {
    this._x0 = this._x1 = this._x2 = this._y0 = this._y1 = this._y2 = NaN;
    this._point = 0;
  },
  lineEnd: function() {
    if (this._line || this._line !== 0 && this._point === 3) this._context.closePath();
    this._line = 1 - this._line;
  },
  point: function(x2, y2) {
    x2 = +x2, y2 = +y2;
    switch (this._point) {
      case 0:
        this._point = 1;
        break;
      case 1:
        this._point = 2;
        break;
      case 2:
        this._point = 3;
        this._line ? this._context.lineTo(this._x2, this._y2) : this._context.moveTo(this._x2, this._y2);
        break;
      case 3:
        this._point = 4;
      // falls through
      default:
        point$2(this, x2, y2);
        break;
    }
    this._x0 = this._x1, this._x1 = this._x2, this._x2 = x2;
    this._y0 = this._y1, this._y1 = this._y2, this._y2 = y2;
  }
};
var cardinalOpen = (function custom4(tension) {
  function cardinal2(context) {
    return new CardinalOpen(context, tension);
  }
  cardinal2.tension = function(tension2) {
    return custom4(+tension2);
  };
  return cardinal2;
})(0);
function point$1(that, x2, y2) {
  var x1 = that._x1, y1 = that._y1, x22 = that._x2, y22 = that._y2;
  if (that._l01_a > epsilon2) {
    var a2 = 2 * that._l01_2a + 3 * that._l01_a * that._l12_a + that._l12_2a, n = 3 * that._l01_a * (that._l01_a + that._l12_a);
    x1 = (x1 * a2 - that._x0 * that._l12_2a + that._x2 * that._l01_2a) / n;
    y1 = (y1 * a2 - that._y0 * that._l12_2a + that._y2 * that._l01_2a) / n;
  }
  if (that._l23_a > epsilon2) {
    var b = 2 * that._l23_2a + 3 * that._l23_a * that._l12_a + that._l12_2a, m = 3 * that._l23_a * (that._l23_a + that._l12_a);
    x22 = (x22 * b + that._x1 * that._l23_2a - x2 * that._l12_2a) / m;
    y22 = (y22 * b + that._y1 * that._l23_2a - y2 * that._l12_2a) / m;
  }
  that._context.bezierCurveTo(x1, y1, x22, y22, that._x2, that._y2);
}
function CatmullRom(context, alpha) {
  this._context = context;
  this._alpha = alpha;
}
CatmullRom.prototype = {
  areaStart: function() {
    this._line = 0;
  },
  areaEnd: function() {
    this._line = NaN;
  },
  lineStart: function() {
    this._x0 = this._x1 = this._x2 = this._y0 = this._y1 = this._y2 = NaN;
    this._l01_a = this._l12_a = this._l23_a = this._l01_2a = this._l12_2a = this._l23_2a = this._point = 0;
  },
  lineEnd: function() {
    switch (this._point) {
      case 2:
        this._context.lineTo(this._x2, this._y2);
        break;
      case 3:
        this.point(this._x2, this._y2);
        break;
    }
    if (this._line || this._line !== 0 && this._point === 1) this._context.closePath();
    this._line = 1 - this._line;
  },
  point: function(x2, y2) {
    x2 = +x2, y2 = +y2;
    if (this._point) {
      var x23 = this._x2 - x2, y23 = this._y2 - y2;
      this._l23_a = Math.sqrt(this._l23_2a = Math.pow(x23 * x23 + y23 * y23, this._alpha));
    }
    switch (this._point) {
      case 0:
        this._point = 1;
        this._line ? this._context.lineTo(x2, y2) : this._context.moveTo(x2, y2);
        break;
      case 1:
        this._point = 2;
        break;
      case 2:
        this._point = 3;
      // falls through
      default:
        point$1(this, x2, y2);
        break;
    }
    this._l01_a = this._l12_a, this._l12_a = this._l23_a;
    this._l01_2a = this._l12_2a, this._l12_2a = this._l23_2a;
    this._x0 = this._x1, this._x1 = this._x2, this._x2 = x2;
    this._y0 = this._y1, this._y1 = this._y2, this._y2 = y2;
  }
};
var catmullRom = (function custom5(alpha) {
  function catmullRom2(context) {
    return alpha ? new CatmullRom(context, alpha) : new Cardinal(context, 0);
  }
  catmullRom2.alpha = function(alpha2) {
    return custom5(+alpha2);
  };
  return catmullRom2;
})(0.5);
function CatmullRomClosed(context, alpha) {
  this._context = context;
  this._alpha = alpha;
}
CatmullRomClosed.prototype = {
  areaStart: noop,
  areaEnd: noop,
  lineStart: function() {
    this._x0 = this._x1 = this._x2 = this._x3 = this._x4 = this._x5 = this._y0 = this._y1 = this._y2 = this._y3 = this._y4 = this._y5 = NaN;
    this._l01_a = this._l12_a = this._l23_a = this._l01_2a = this._l12_2a = this._l23_2a = this._point = 0;
  },
  lineEnd: function() {
    switch (this._point) {
      case 1: {
        this._context.moveTo(this._x3, this._y3);
        this._context.closePath();
        break;
      }
      case 2: {
        this._context.lineTo(this._x3, this._y3);
        this._context.closePath();
        break;
      }
      case 3: {
        this.point(this._x3, this._y3);
        this.point(this._x4, this._y4);
        this.point(this._x5, this._y5);
        break;
      }
    }
  },
  point: function(x2, y2) {
    x2 = +x2, y2 = +y2;
    if (this._point) {
      var x23 = this._x2 - x2, y23 = this._y2 - y2;
      this._l23_a = Math.sqrt(this._l23_2a = Math.pow(x23 * x23 + y23 * y23, this._alpha));
    }
    switch (this._point) {
      case 0:
        this._point = 1;
        this._x3 = x2, this._y3 = y2;
        break;
      case 1:
        this._point = 2;
        this._context.moveTo(this._x4 = x2, this._y4 = y2);
        break;
      case 2:
        this._point = 3;
        this._x5 = x2, this._y5 = y2;
        break;
      default:
        point$1(this, x2, y2);
        break;
    }
    this._l01_a = this._l12_a, this._l12_a = this._l23_a;
    this._l01_2a = this._l12_2a, this._l12_2a = this._l23_2a;
    this._x0 = this._x1, this._x1 = this._x2, this._x2 = x2;
    this._y0 = this._y1, this._y1 = this._y2, this._y2 = y2;
  }
};
var catmullRomClosed = (function custom6(alpha) {
  function catmullRom2(context) {
    return alpha ? new CatmullRomClosed(context, alpha) : new CardinalClosed(context, 0);
  }
  catmullRom2.alpha = function(alpha2) {
    return custom6(+alpha2);
  };
  return catmullRom2;
})(0.5);
function CatmullRomOpen(context, alpha) {
  this._context = context;
  this._alpha = alpha;
}
CatmullRomOpen.prototype = {
  areaStart: function() {
    this._line = 0;
  },
  areaEnd: function() {
    this._line = NaN;
  },
  lineStart: function() {
    this._x0 = this._x1 = this._x2 = this._y0 = this._y1 = this._y2 = NaN;
    this._l01_a = this._l12_a = this._l23_a = this._l01_2a = this._l12_2a = this._l23_2a = this._point = 0;
  },
  lineEnd: function() {
    if (this._line || this._line !== 0 && this._point === 3) this._context.closePath();
    this._line = 1 - this._line;
  },
  point: function(x2, y2) {
    x2 = +x2, y2 = +y2;
    if (this._point) {
      var x23 = this._x2 - x2, y23 = this._y2 - y2;
      this._l23_a = Math.sqrt(this._l23_2a = Math.pow(x23 * x23 + y23 * y23, this._alpha));
    }
    switch (this._point) {
      case 0:
        this._point = 1;
        break;
      case 1:
        this._point = 2;
        break;
      case 2:
        this._point = 3;
        this._line ? this._context.lineTo(this._x2, this._y2) : this._context.moveTo(this._x2, this._y2);
        break;
      case 3:
        this._point = 4;
      // falls through
      default:
        point$1(this, x2, y2);
        break;
    }
    this._l01_a = this._l12_a, this._l12_a = this._l23_a;
    this._l01_2a = this._l12_2a, this._l12_2a = this._l23_2a;
    this._x0 = this._x1, this._x1 = this._x2, this._x2 = x2;
    this._y0 = this._y1, this._y1 = this._y2, this._y2 = y2;
  }
};
var catmullRomOpen = (function custom7(alpha) {
  function catmullRom2(context) {
    return alpha ? new CatmullRomOpen(context, alpha) : new CardinalOpen(context, 0);
  }
  catmullRom2.alpha = function(alpha2) {
    return custom7(+alpha2);
  };
  return catmullRom2;
})(0.5);
function LinearClosed(context) {
  this._context = context;
}
LinearClosed.prototype = {
  areaStart: noop,
  areaEnd: noop,
  lineStart: function() {
    this._point = 0;
  },
  lineEnd: function() {
    if (this._point) this._context.closePath();
  },
  point: function(x2, y2) {
    x2 = +x2, y2 = +y2;
    if (this._point) this._context.lineTo(x2, y2);
    else this._point = 1, this._context.moveTo(x2, y2);
  }
};
function sign(x2) {
  return x2 < 0 ? -1 : 1;
}
function slope3(that, x2, y2) {
  var h0 = that._x1 - that._x0, h1 = x2 - that._x1, s0 = (that._y1 - that._y0) / (h0 || h1 < 0 && -0), s1 = (y2 - that._y1) / (h1 || h0 < 0 && -0), p = (s0 * h1 + s1 * h0) / (h0 + h1);
  return (sign(s0) + sign(s1)) * Math.min(Math.abs(s0), Math.abs(s1), 0.5 * Math.abs(p)) || 0;
}
function slope2(that, t) {
  var h = that._x1 - that._x0;
  return h ? (3 * (that._y1 - that._y0) / h - t) / 2 : t;
}
function point(that, t0, t1) {
  var x0 = that._x0, y0 = that._y0, x1 = that._x1, y1 = that._y1, dx = (x1 - x0) / 3;
  that._context.bezierCurveTo(x0 + dx, y0 + dx * t0, x1 - dx, y1 - dx * t1, x1, y1);
}
function MonotoneX(context) {
  this._context = context;
}
MonotoneX.prototype = {
  areaStart: function() {
    this._line = 0;
  },
  areaEnd: function() {
    this._line = NaN;
  },
  lineStart: function() {
    this._x0 = this._x1 = this._y0 = this._y1 = this._t0 = NaN;
    this._point = 0;
  },
  lineEnd: function() {
    switch (this._point) {
      case 2:
        this._context.lineTo(this._x1, this._y1);
        break;
      case 3:
        point(this, this._t0, slope2(this, this._t0));
        break;
    }
    if (this._line || this._line !== 0 && this._point === 1) this._context.closePath();
    this._line = 1 - this._line;
  },
  point: function(x2, y2) {
    var t1 = NaN;
    x2 = +x2, y2 = +y2;
    if (x2 === this._x1 && y2 === this._y1) return;
    switch (this._point) {
      case 0:
        this._point = 1;
        this._line ? this._context.lineTo(x2, y2) : this._context.moveTo(x2, y2);
        break;
      case 1:
        this._point = 2;
        break;
      case 2:
        this._point = 3;
        point(this, slope2(this, t1 = slope3(this, x2, y2)), t1);
        break;
      default:
        point(this, this._t0, t1 = slope3(this, x2, y2));
        break;
    }
    this._x0 = this._x1, this._x1 = x2;
    this._y0 = this._y1, this._y1 = y2;
    this._t0 = t1;
  }
};
function MonotoneY(context) {
  this._context = new ReflectContext(context);
}
(MonotoneY.prototype = Object.create(MonotoneX.prototype)).point = function(x2, y2) {
  MonotoneX.prototype.point.call(this, y2, x2);
};
function ReflectContext(context) {
  this._context = context;
}
ReflectContext.prototype = {
  moveTo: function(x2, y2) {
    this._context.moveTo(y2, x2);
  },
  closePath: function() {
    this._context.closePath();
  },
  lineTo: function(x2, y2) {
    this._context.lineTo(y2, x2);
  },
  bezierCurveTo: function(x1, y1, x2, y2, x3, y3) {
    this._context.bezierCurveTo(y1, x1, y2, x2, y3, x3);
  }
};
function Natural(context) {
  this._context = context;
}
Natural.prototype = {
  areaStart: function() {
    this._line = 0;
  },
  areaEnd: function() {
    this._line = NaN;
  },
  lineStart: function() {
    this._x = [];
    this._y = [];
  },
  lineEnd: function() {
    var x2 = this._x, y2 = this._y, n = x2.length;
    if (n) {
      this._line ? this._context.lineTo(x2[0], y2[0]) : this._context.moveTo(x2[0], y2[0]);
      if (n === 2) {
        this._context.lineTo(x2[1], y2[1]);
      } else {
        var px = controlPoints(x2), py = controlPoints(y2);
        for (var i0 = 0, i1 = 1; i1 < n; ++i0, ++i1) {
          this._context.bezierCurveTo(px[0][i0], py[0][i0], px[1][i0], py[1][i0], x2[i1], y2[i1]);
        }
      }
    }
    if (this._line || this._line !== 0 && n === 1) this._context.closePath();
    this._line = 1 - this._line;
    this._x = this._y = null;
  },
  point: function(x2, y2) {
    this._x.push(+x2);
    this._y.push(+y2);
  }
};
function controlPoints(x2) {
  var i, n = x2.length - 1, m, a2 = new Array(n), b = new Array(n), r = new Array(n);
  a2[0] = 0, b[0] = 2, r[0] = x2[0] + 2 * x2[1];
  for (i = 1; i < n - 1; ++i) a2[i] = 1, b[i] = 4, r[i] = 4 * x2[i] + 2 * x2[i + 1];
  a2[n - 1] = 2, b[n - 1] = 7, r[n - 1] = 8 * x2[n - 1] + x2[n];
  for (i = 1; i < n; ++i) m = a2[i] / b[i - 1], b[i] -= m, r[i] -= m * r[i - 1];
  a2[n - 1] = r[n - 1] / b[n - 1];
  for (i = n - 2; i >= 0; --i) a2[i] = (r[i] - a2[i + 1]) / b[i];
  b[n - 1] = (x2[n] + a2[n - 1]) / 2;
  for (i = 0; i < n - 1; ++i) b[i] = 2 * x2[i + 1] - a2[i + 1];
  return [a2, b];
}
function Step(context, t) {
  this._context = context;
  this._t = t;
}
Step.prototype = {
  areaStart: function() {
    this._line = 0;
  },
  areaEnd: function() {
    this._line = NaN;
  },
  lineStart: function() {
    this._x = this._y = NaN;
    this._point = 0;
  },
  lineEnd: function() {
    if (0 < this._t && this._t < 1 && this._point === 2) this._context.lineTo(this._x, this._y);
    if (this._line || this._line !== 0 && this._point === 1) this._context.closePath();
    if (this._line >= 0) this._t = 1 - this._t, this._line = 1 - this._line;
  },
  point: function(x2, y2) {
    x2 = +x2, y2 = +y2;
    switch (this._point) {
      case 0:
        this._point = 1;
        this._line ? this._context.lineTo(x2, y2) : this._context.moveTo(x2, y2);
        break;
      case 1:
        this._point = 2;
      // falls through
      default: {
        if (this._t <= 0) {
          this._context.lineTo(this._x, y2);
          this._context.lineTo(x2, y2);
        } else {
          var x1 = this._x * (1 - this._t) + x2 * this._t;
          this._context.lineTo(x1, this._y);
          this._context.lineTo(x1, y2);
        }
        break;
      }
    }
    this._x = x2, this._y = y2;
  }
};

// src/model.ts
var TAU = 2 * Math.PI;
function signedAngle(from, to) {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}
function race(monsterAngle, destination, speed) {
  const turn = signedAngle(monsterAngle, destination);
  const monsterTime = Math.abs(turn) / speed;
  return { turn, monsterTime, boatTime: 1, escaped: Math.abs(turn) > speed };
}
function point2(angle2, radius2 = 1) {
  return [Math.cos(angle2) * radius2, Math.sin(angle2) * radius2];
}
function stepFree(state, direction, speed, dt) {
  if (state.outcome || dt <= 0) return state;
  const length = Math.hypot(...direction);
  const dx = length > 1 ? direction[0] / length : direction[0];
  const dy = length > 1 ? direction[1] / length : direction[1];
  let duration = dt;
  const a2 = dx * dx + dy * dy;
  const b = 2 * (state.x * dx + state.y * dy);
  const c = state.x * state.x + state.y * state.y - 1;
  let reachesShore = false;
  if (a2 > 0 && (state.x + dx * dt) ** 2 + (state.y + dy * dt) ** 2 >= 1) {
    duration = Math.max(0, Math.min(dt, (-b + Math.sqrt(Math.max(0, b * b - 4 * a2 * c))) / (2 * a2)));
    reachesShore = true;
  }
  const x2 = state.x + dx * duration, y2 = state.y + dy * duration;
  const desired = Math.hypot(x2, y2) > 1e-10 ? Math.atan2(y2, x2) : state.monster;
  const turn = signedAngle(state.monster, desired);
  const monster2 = state.monster + Math.sign(turn) * Math.min(Math.abs(turn), speed * duration);
  const outcome = reachesShore ? Math.abs(signedAngle(monster2, Math.atan2(y2, x2))) < 1e-9 ? "caught" : "escaped" : null;
  return { x: x2, y: y2, monster: monster2, outcome };
}
function nextChallengeSpeed(best) {
  if (best === null || !Number.isFinite(best) || best < 4) return 4;
  const target2 = 1 + Math.PI;
  if (best >= target2) return target2;
  const next = best + (target2 - best) / 2;
  return next >= target2 ? best : next;
}

// src/tools.ts
function directEscape(x2, y2, monster2, destination, speed) {
  const [tx, ty] = point2(destination);
  const boatDistance = Math.hypot(tx - x2, ty - y2);
  const monsterDistance = Math.abs(signedAngle(monster2, destination));
  return {
    boatDistance,
    monsterDistance,
    boatTime: boatDistance,
    monsterTime: monsterDistance / speed,
    safe: boatDistance < monsterDistance / speed
  };
}

// src/shore-trace.ts
function shoreTrace(angles, cx2 = 300, cy2 = 300, radius2 = 210) {
  if (angles.length < 2) return "";
  const point3 = (a2) => [cx2 + radius2 * Math.cos(a2), cy2 + radius2 * Math.sin(a2)];
  const start = point3(angles[0]);
  let path2 = `M${start[0]},${start[1]}`;
  let segmentStart = angles[0], last = angles[0], direction = 0;
  const append2 = (from, to) => {
    const turn = to - from;
    if (Math.abs(turn) < 1e-10) return;
    const pieces = Math.ceil(Math.abs(turn) / Math.PI);
    for (let i = 1; i <= pieces; i++) {
      const end = point3(from + turn * i / pieces);
      path2 += `A${radius2},${radius2} 0 0,${turn > 0 ? 1 : 0} ${end[0]},${end[1]}`;
    }
  };
  for (const angle2 of angles.slice(1)) {
    const nextDirection = Math.sign(angle2 - last);
    if (nextDirection && direction && nextDirection !== direction) {
      append2(segmentStart, last);
      segmentStart = last;
    }
    if (nextDirection) direction = nextDirection;
    last = angle2;
  }
  append2(segmentStart, last);
  return path2;
}

// src/story.ts
var levels = [
  {
    title: "Something in the reeds",
    speed: 2,
    hook: "A gust drops the picnic bell\u2019s ribbon into the lake. You\u2019ve fished it out, and now Moss wants to race you back to shore.",
    copy: "A gust whips the blue ribbon off the picnic bell. You row to the middle of Circle Lake and fish it out with an oar. Two furry ears poke up through the reeds. \u201CShore tag?\u201D calls Moss. He\u2019s the little monster who rings the bell. Every picnic day he ties that ribbon where even the boats across the lake can see it.",
    invitation: "Moss can\u2019t swim, but he can run along the bank twice as fast as you can row. Point an oar at your landing spot. You have to row straight there. He gets to choose which way around the bank to run. If he\u2019s there when you land, he can tag you. Land first and you can hop out and outrun him on foot."
  },
  {
    title: "Mud on his boots",
    speed: 3,
    hook: "Moss knocks the mud off his boots. Can you send him the long way around the lake?",
    copy: "Moss sits on a stump and knocks two great clods of mud off his boots. \u201CThose were heavy,\u201D he says. He takes a practice run. This time, for every boat length you row, he can run three. You loop the wet ribbon through the handle of the picnic basket and push off for another round.",
    invitation: "From the middle, a straight trip to any patch of shore takes you just as long. Pick two possible landings and trace Moss\u2019s way to each with your finger. Which one would you rather send him to?"
  },
  {
    title: "One more stride",
    speed: 3.25,
    hook: "Moss is faster again. Try sending him around as much of the bank as you can.",
    copy: "Moss rolls up his cuffs. His boots go pat-pat-pat along the hard sand, just a little quicker than before. \u201CPick a spot,\u201D he calls. \u201CI\u2019ll meet you there!\u201D You hold an oar across the boat like a pointer and look around the whole lake.",
    invitation: "Moss can cover three and a quarter boat lengths while you row one. Choose a landing and watch how much shore he runs past. On your next try, send him a different way. Which race feels closest?"
  },
  {
    title: "A boat that can steer",
    speed: 3.25,
    hook: "This boat can turn. Try a turn close to the middle and see how far Moss has to run.",
    copy: "\u201CYour turn to make a rule,\u201D says Moss. You dip just the left oar. The bow swings round and a little curl of water peels away. \u201CThis time I get to change my mind!\u201D Moss laughs. He\u2019ll follow you along the bank and try to be beside you when you land.",
    invitation: "Moss runs exactly as fast as in the last round. Try turning while you\u2019re close to the middle. Then try turning near the reeds. Watch how far his boots have to go to keep up with each turn."
  },
  {
    title: "Four bootprints",
    speed: 4,
    hook: "Moss can run four boat lengths while you row one. Try changing where you leave your loop.",
    copy: "Moss hangs his coat on a branch. He kneels in the sand and draws one little boat, then four long bootprints beside it. \u201CThat\u2019s how far I can go now.\u201D He hands you the stick. \u201CShow me where you think you\u2019ll land.\u201D",
    invitation: "Draw the trip you want to try. You can change your mind once you\u2019re on the water. Watch where his boots are when you make your last turn. On your next trip, change just that turn and see who gets more room at the bank."
  },
  {
    title: "The bell-ringer\u2019s record",
    speed: 4,
    hook: "How fast can Moss run before he catches you? Each escape sets a faster race.",
    copy: "The blue ribbon is fluttering from the picnic bell again. Under it, Moss has hung a scrap of bark for the lake record. \u201CTell me how fast I can run and still have to watch you sail past my toes.\u201D He\u2019s left a space on the bark for your best escape.",
    invitation: "The record board starts at 4\xD7. Beat that and Moss tries about 4.07\xD7, halfway to the mark at about 4.14\xD7. Each win closes half the gap that is left. However small the gap gets, half of it still remains. Each new speed stays below the mark. A tag gives you another go at the same speed. What would you change about your last turn?"
  }
];
var escapeLines = [
  "You made it! You leap out with the wet ribbon and sprint up the bank. By the time Moss reaches your boat, you\u2019re wringing blue drops onto the picnic blanket.",
  "You made it! Sand flies from Moss\u2019s boots as he rounds the bend. You\u2019re already on foot. He finds two little puddles where your shoes left the boat.",
  "",
  "You made it! Moss follows the last bend in your wake with one paw. \u201CYou were going that way,\u201D he says, \u201Cand then you weren\u2019t!\u201D",
  "You made it! You tie the ribbon back on the bell. Across the lake a picnic boat tips an oar in thanks. Moss pats down the sand beside it so the two of you can draw the turn that got you home."
];

// src/field-guide.ts
var radius = 76;
var cx = 124;
var cy = 88;
var ink = "#285e51";
var clay = "#a85837";
var plum = "#794f82";
function spot(r, a2) {
  return [cx + radius * r * Math.cos(a2), cy - radius * r * Math.sin(a2)];
}
function segment(from, to, color, dashed = false) {
  return `<path d="M${from} L${to}" fill="none" stroke="${color}" stroke-width="2.5" ${dashed ? 'stroke-dasharray="4 4"' : ""}/>`;
}
function arc(r, start, turn, color, width = 4, dash = "") {
  const pixels = radius * r;
  return `<path d="M${spot(r, start)} A${pixels},${pixels} 0 ${Math.abs(turn) > Math.PI ? 1 : 0} ${turn > 0 ? 0 : 1} ${spot(r, start + turn)}" fill="none" stroke="${color}" stroke-width="${width}" stroke-dasharray="${dash || "none"}"/>`;
}
function mark(p, color, size = 4) {
  if (color === clay) return `<rect x="${p[0] - size}" y="${p[1] - size}" width="${2 * size}" height="${2 * size}" rx="1" fill="${color}" stroke="#fffaf0" stroke-width="1.5"/>`;
  if (color === plum) return `<path d="M${p[0]},${p[1] - size - 1} l${size + 1},${size + 1} l-${size + 1},${size + 1} l-${size + 1},-${size + 1} Z" fill="${color}" stroke="#fffaf0" stroke-width="1.5"/>`;
  return `<circle cx="${p[0]}" cy="${p[1]}" r="${size}" fill="${color}" stroke="#fffaf0" stroke-width="1.5"/>`;
}
function key(y2, color, label) {
  return `${mark([224, y2 - 4], color, 5)}<text x="236" y="${y2}">${label}</text>`;
}
function lineKey(y2, color, label, dash = "") {
  return `<path d="M217,${y2 - 4}h14" stroke="${color}" stroke-width="3" stroke-dasharray="${dash || "none"}"/><text x="236" y="${y2}">${label}</text>`;
}
function lake(alt, shapes) {
  return `<svg class="math-figure field-figure" viewBox="32 0 310 176" role="img" aria-label="${alt}">
    <circle cx="${cx}" cy="${cy}" r="${radius}" fill="#d8eae4" stroke="#8cae9f" stroke-width="2"/>
    <circle cx="${cx}" cy="${cy}" r="2.5" fill="${ink}"/>${shapes}</svg>`;
}
function cordFigure(turn) {
  const straight = segment(spot(0, 0), spot(1, 0), ink);
  const arms = segment(spot(0, 0), spot(1, turn), ink, true);
  let cords = "";
  for (let i = 0; i < turn; i++) {
    cords += arc(1, i, Math.min(turn - i, 1), i % 2 ? plum : clay, 5, i % 2 ? "5 2" : "") + mark(spot(1, i), ink, 2.8);
  }
  return lake(
    `A radius points right. ${turn === Math.PI ? "Half a turn" : turn + " radian" + (turn === 1 ? "" : "s")} is marked along the shore in cord lengths. A dashed line points to the end of the measured arc.`,
    straight + arms + cords + mark(spot(1, turn), ink, 3) + lineKey(69, ink, "Radius") + lineKey(94, clay, "Bent cord") + (turn > 1 ? lineKey(119, plum, "Next cord", "5 2") : "")
  );
}
function lapStart([x2, y2]) {
  return `<circle cx="${x2}" cy="${y2}" r="3" stroke="#5c7366" stroke-width="1.5" fill="#fffaf0"/>`;
}
function loopFigure(r) {
  const shoreTurn = Math.PI / 2, boatTurn = shoreTurn / (4 * r);
  const alt = r === 0.25 ? "Both travelers reach the top of their own circles together." : "The boat on the smaller loop has passed the top while Moss has just reached it.";
  return lake(
    `Both start on the right. ${alt}`,
    `<circle cx="${cx}" cy="${cy}" r="${radius * r}" fill="none" stroke="${ink}" stroke-dasharray="2 2"/>` + segment(spot(0, 0), spot(1, 0), "#8cae9f", true) + segment(spot(0, 0), spot(1, shoreTurn), clay, true) + arc(1, 0, shoreTurn, clay) + arc(r, 0, boatTurn, ink) + lapStart(spot(r, 0)) + lapStart(spot(1, 0)) + mark(spot(1, shoreTurn), clay) + mark(spot(r, boatTurn), ink) + key(65, ink, "Boat") + key(90, clay, "Moss") + lapStart([224, 111]) + '<text x="236" y="115">Start</text>'
  );
}
function compassFigure() {
  return lake(
    "Moss\u2019s bootprints on the left and a star on the right are opposite. The upper and lower routes to the star each measure half a lap.",
    arc(1, 0, Math.PI, clay) + arc(1, 0, -Math.PI, plum, 4, "5 3") + segment(spot(1, 0), spot(1, Math.PI), ink, true) + mark(spot(1, Math.PI), clay, 5) + `<text x="${cx + radius}" y="${cy + 5}" text-anchor="middle">\u2605</text>` + lineKey(69, clay, "Upper bank") + lineKey(94, plum, "Lower bank", "5 3")
  );
}
function tangentTriangle() {
  const r = 0.25, turn = Math.acos(r);
  const center = spot(0, 0), boat2 = spot(r, 0), landing = spot(1, turn);
  return lake(
    "A right triangle joins the middle, the boat on the quarter-radius ring, and the landing. The boat\u2019s path meets its starting radius at a square corner. The colored shore arc spans the angle at the middle.",
    `<circle cx="${cx}" cy="${cy}" r="${r * radius}" fill="none" stroke="${ink}" stroke-dasharray="2 2"/>` + segment(center, spot(1, 0), "#8cae9f", true) + segment(center, boat2, ink) + segment(boat2, landing, ink) + segment(center, landing, plum, true) + `<path d="M${boat2[0] - 5} ${cy} v-5 h5" stroke="${ink}" fill="none"/>` + arc(1, 0, turn, clay) + arc(0.13, 0, turn, clay, 2) + lineKey(58, ink, "Boat\u2019s dash") + lineKey(83, plum, "Lake radius", "4 4") + lineKey(108, clay, "Extra bank")
  );
}
var exitRadius = 0.24;
var exitGap = 3.08;
function exitFigure(tangent) {
  const start = spot(exitRadius, 0);
  const angle2 = tangent ? Math.acos(exitRadius) : 0;
  const end = spot(1, angle2);
  const distance = tangent ? Math.sqrt(1 - exitRadius ** 2) : 1 - exitRadius;
  const turn = 4 * distance;
  return lake(
    tangent ? "From just inside the quarter-radius ring the boat rows up a line touching its loop. Moss follows the lower bank and is still well short of the landing." : "From the same start the boat rows right to the nearest bank. Moss follows the lower bank and almost reaches the landing.",
    `<circle cx="${cx}" cy="${cy}" r="${radius * exitRadius}" fill="none" stroke="${ink}" stroke-dasharray="2 2"/>` + segment(spot(0, 0), start, ink, true) + segment(start, end, ink, true) + mark(start, ink, 2) + mark(end, plum, 6) + `<g class="exit-track">${arc(1, -exitGap, turn, clay)}<g class="traveler" transform="translate(${spot(1, -exitGap + turn)})">${mark([0, 0], clay)}</g></g>
     <g class="exit-track">${segment(start, end, ink)}<g class="traveler" transform="translate(${end})">${mark([0, 0], ink, 3)}</g></g>` + key(60, ink, "Boat") + key(85, clay, "Moss") + key(110, plum, "Landing")
  );
}
var radianReading = "On your map, cut a cord that just reaches from the middle to the bank. Bend it along the bank and mark its two ends. The curved stretch between the marks is an arc. Now put your finger in the middle. Point to the first mark and turn to point to the second. The turn you just made has a name. It\u2019s one radian.";
var radianDetail = `<details class="field-detail"><summary>What does one ruler mark have to do with a turn?</summary><p>${radianReading}</p>${cordFigure(1)}<p>Each full space between marks on the curved ruler adds one radian to the turn. Try a longer stretch of shore in the journal.</p></details>`;
var lessons = {
  ruler: {
    intro: "There\u2019s a piece of cord in the bow. Stretch it across the blue part of your map or bend it along the bank. That makes it a fine ruler for two very different trips.",
    reading: "A line from the middle of a circle to its edge is a radius. Cut a cord that length on your map. Pin one end in the middle and swing the other around. Its tip reaches every landing. Now lay the cord along the bank, starting at Moss. Each tick shows where a whole cord ends. Try moving your landing and see whose trip changes length.",
    visual: radianDetail,
    question: "You move your landing flag along the bank. From the middle, how many cords does the straight boat trip take?",
    choices: ["One cord at every landing", "More cords the farther Moss has to run", "Half a cord at every landing"],
    correct: 0,
    feedback: "Swing one end of the cord around the lake while holding the other at the middle. Its tip still touches the bank."
  },
  opposite: {
    intro: "Moss can run left or right. Can you find a landing where both ways are equally long? The Compass puts a star on that patch of sand.",
    reading: "Draw a straight line from Moss through the middle and keep going until it hits the other bank. That line all the way across is a diameter. Moss can turn either way to reach the star. Both trips cost him half a lap. Slide the landing a little off the star and one of those trips gets shorter. He can take that shortcut.",
    visual: compassFigure() + "<p>In a steering round the star moves with Moss. Watch for the moment your boat sits on the line between the middle and the star.</p>",
    question: "Where could you put a flag so Moss has to run just as far whichever way he turns?",
    choices: ["Beside one of his boots", "At the star across the middle", "A quarter of the way around"],
    correct: 1,
    feedback: "Trace both colored paths with a finger. Where do they meet again after leaving Moss\u2019s bootprints?"
  },
  safe: {
    intro: "Pick a landing for a dash and Moss will pick his quickest way there. A colored strip along the bank can help you compare the two arrival times before you push off.",
    reading: "Imagine calling \u201Ctime!\u201D the instant your boat lands. From the middle, you\u2019ve rowed one radius. Moss runs twice as fast in this race, so he\u2019s had time to run two radii. Trace his path in each picture. Could two lengths of your measuring cord get him all the way to your landing?",
    visual: `<svg class="math-figure safe-lesson-figure" viewBox="0 0 500 210" role="img" aria-label="Both boats start in the middle. Moss runs twice as fast. The boat beats him to the opposite bank, but he beats the boat to a landing a quarter lap away."><text x="125" y="20" text-anchor="middle">Opposite shore</text><text x="375" y="20" text-anchor="middle">A closer shore point</text><circle cx="125" cy="92" r="55" fill="#cce7df" stroke="#9ab8a5" stroke-width="2"/><path d="M70 92 A55 55 0 0 1 180 92" fill="none" stroke="#c98665" stroke-width="5"/><path d="M125 92 H180" stroke="#315e4d" stroke-width="3"/><rect x="64" y="86" width="12" height="12" fill="#a85837"/><path d="M180 85l7 7-7 7-7-7z" fill="#237e58"/><circle cx="125" cy="92" r="4" fill="#315e4d"/><circle cx="375" cy="92" r="55" fill="#cce7df" stroke="#9ab8a5" stroke-width="2"/><path d="M320 92 A55 55 0 0 1 375 37" fill="none" stroke="#c98665" stroke-width="5"/><path d="M375 92 V37" stroke="#315e4d" stroke-width="3"/><rect x="314" y="86" width="12" height="12" fill="#a85837"/><path d="M375 30l7 7-7 7-7-7z" fill="#a85837"/><circle cx="375" cy="92" r="4" fill="#315e4d"/><text x="125" y="166" text-anchor="middle">Boat lands first</text><text x="375" y="166" text-anchor="middle">Moss gets there first</text><text x="250" y="195" text-anchor="middle">Each boat rows one radius from the middle</text></svg><p>On the left Moss needs a little more than three cord lengths. Two won\u2019t reach. On the right his trip is only about one and a half cords. He gets there with time to spare. The solid green band picks out landings where an immediate full-speed dash wins even if Moss guesses where you\u2019re going.</p><details class="field-detail"><summary>Put the two trips on a clock</summary><p>Call one middle-to-bank row one beat. Moss runs two radii per beat. To run halfway round he needs about 3.14 \xF7 2 = 1.57 beats. To run a quarter lap he needs about 1.57 \xF7 2 = 0.79 beats. Your boat takes one beat in both pictures.</p></details>`,
    question: "Why does the solid band include the opposite landing in this race?",
    choices: ["Moss slows down on bends", "His trip takes longer, even at twice your speed", "You row faster on the way back"],
    correct: 1,
    feedback: "Lay two cord lengths along his half of the bank. How much farther does he still have to go?"
  },
  inner: {
    intro: "Imagine drawing a little racetrack on the water inside Moss\u2019s big one. Could you finish a lap before he does?",
    reading: "Put both travelers on the right of the map, then send them around toward the top. Moss runs four times as fast. Give the boat a track one quarter as wide as his. Its whole lap, and each little piece of that lap, is one quarter as long. Find the little circle for your boat and the square for Moss. By the time Moss gets to the top, the boat has reached the top of its own track.",
    visual: loopFigure(0.25) + "<p>What if you moved the boat a little closer to the middle? Moss would still have just as far to run. You\u2019d reach the top of your shorter track first. The dashed ring marks where your lap times match. Inside that ring, each lap can give you a lead.</p>",
    question: "Moss keeps the same pace. Which change lets you finish a lap sooner?",
    choices: ["Rowing a smaller circle at the same speed", "Rowing a larger circle at the same speed", "Staying on the same circle"],
    correct: 0,
    feedback: "Imagine unrolling each loop like a length of ribbon. Which one would take you less time to row?"
  }
};
var cordPage = {
  title: "How much of a turn is one cord?",
  copy: radianReading,
  activity: "cord",
  note: "Choose three cords, then a half-turn. See that last little piece of bank? It\u2019s the reason three radians comes close to turning you around, but leaves you pointing a little off to one side.",
  extra: '<details class="field-detail"><summary>How does this fit with degrees?</summary><p>A full spin is 360 degrees. Half a spin is 180 degrees or \u03C0 radians (about 3.14 radians). All the way around is 2\u03C0 radians. One radian is a little less than a sixth of a spin, about 57 degrees. The heading control uses degrees to tell your boat which way to point.</p><p>To find a turn in radians, divide the distance along the curved edge by the radius. A 6-step arc on a circle with a 3-step radius makes the same 2-radian turn as a 2-step arc on a circle with a 1-step radius.</p></details>'
};
var piPages = [
  {
    title: "The best landing spot",
    copy: "Stretch your measuring cord from the middle to the bank on your map. Pin one end at the middle and swing the other end around the lake. Its tip touches every landing. Now trace the bank with your finger the way Moss would run.",
    visual: compassFigure(),
    note: "At the star, Moss has half a lap to run whichever way he turns. Move the landing even a little and you give him a shortcut on one side. So if you want to make his run as long as possible, the star is the place to test."
  },
  {
    title: "Unwrap half the shore",
    copy: "Imagine lifting the sandy half of the bank off your map like a piece of ribbon. If you smoothed out every bend, how many boat trips from middle to shore would fit along it?",
    activity: "unwrap",
    visual: `<svg class="math-figure lesson-figure pi-unwrap" viewBox="65 0 320 174" role="img" aria-label="The half-shore straightens into a ribbon slightly longer than the three radii beneath it."><text x="100" y="20">Half the shore</text><path class="unwrap-curve" fill="none" stroke="#b96f50" stroke-width="6"/><path d="M100 126 H325" stroke="#5d9e94" stroke-width="10"/><path d="M100 118 v16 M175 118 v16 M250 118 v16 M325 118 v16" stroke="#315e4d" stroke-width="2"/><text x="137" y="152" text-anchor="middle">1 radius</text><text x="212" y="152" text-anchor="middle">1 radius</text><text x="287" y="152" text-anchor="middle">1 radius</text></svg><button class="secondary replay" id="replay-unwrap">\u21BB Unroll again</button>`,
    note: "Three whole radii fit. See the little bit of ribbon sticking out at the end? That bit matters in a close race."
  },
  {
    title: "Meet \u03C0 (pi)",
    copy: "A mapmaker could draw Circle Lake small enough to fit on a stamp. Half the bank would still stretch a little past three map radii. Enlarge the map and both lengths grow together. The number of radii that fit stays exactly the same.",
    visual: '<div class="lesson-callout"><strong>Half a lap measures \u03C0 radii.</strong><p>\u03C0 is the Greek letter pi, pronounced \u201Cpie.\u201D It stands for a number that begins 3.14159\u2026 The digits keep going. For a quick estimate, use 3.14.</p></div>',
    note: "All the way around a circle is its circumference. Straight across through the middle is its diameter (two radii). Lay two half-shore ribbons end to end and you have the circumference. Lay two radii end to end and you have the diameter. Half the bank fits just over three radii. The whole bank fits just over three diameters. The exact count in both cases is \u03C0."
  },
  cordPage,
  {
    title: "Could Moss reach the star?",
    copy: "Give the boat one beat to row from the middle to the star. In that beat Moss can run 3.25 radii. Hold that distance against the ribbon you unrolled. Which one sticks out farther?",
    visual: `<svg class="math-figure lesson-figure" viewBox="0 0 370 116" role="img" aria-label="Moss can cover 3.25 radii in a beat. He needs only about 3.14 to reach the opposite shore."><text x="10" y="35">Half-shore</text><path d="M90 30 h${Math.PI * 65}" stroke="#bf7958" stroke-width="10"/><text x="307" y="35">\u2248 3.14</text><text x="10" y="76">One beat</text><path d="M90 71 h${3.25 * 65}" stroke="#426e5e" stroke-width="10"/><text x="307" y="76">3.25</text><text x="180" y="103" text-anchor="middle">Distances in lake radii</text></svg>`,
    note: "Moss can run past the star in the time your boat takes to get there. At a speed of exactly \u03C0 times yours, his boot and your bow would touch the same patch of sand together. That still counts as a tag."
  },
  {
    title: "What the footprints prove",
    copy: "You can stop hunting for a hidden landing. Moss can beat you to the star, and every other landing gives him a shorter run. That covers every straight trip from the middle of this lake, even the ones you haven\u2019t tried.",
    visual: '<div class="lesson-callout"><strong>Moss points at your oars.</strong><p>\u201CWho said your whole trip has to be straight?\u201D</p></div>',
    note: "Keep the same fast runner. Give the boat a turn before its dash for land. Which part of the footprint argument changes now?"
  }
];
var routeSketch = [
  {
    title: "Put the middle between you",
    copy: "Moss draws a little lake in the sand and plants a twig for each of his boots. \u201CNext time I\u2019ll run four times as fast. Where do you want me when you make for land?\u201D You put his boots on one side of the drawing and your boat on the other.",
    visual: lake(
      "The boat is on the right of a small dashed ring. Moss is nearly across from it on the left bank. A dotted line runs from Moss through the middle to the opposite bank.",
      segment(spot(1, -exitGap), spot(1, Math.PI - exitGap), "#688778", true) + `<circle cx="${cx}" cy="${cy}" r="${radius / 4}" fill="none" stroke="${ink}" stroke-dasharray="3 3"/>` + arc(exitRadius, -Math.PI / 2, Math.PI / 2, ink, 3) + mark(spot(exitRadius, 0), ink) + mark(spot(1, -exitGap), clay) + key(69, ink, "Boat") + key(94, clay, "Moss")
    ),
    note: "First, row out to just inside the dashed ring. Next, press a Circle button and keep looping. Follow the gold star with your eyes. It moves as Moss runs. As your boat draws close to the line between the middle and the star, Moss has nearly half a lap to run to your side. That\u2019s the moment to pick your exit.",
    extra: '<details class="field-detail"><summary>How do I hold that circle?</summary><p>Turn on Circles to see the ring and Compass to see the star. In the 4\xD7 race the ring lies a quarter of the way to shore. Try a point just inside it, such as (0.24, 0) in Plan route. At the last point the boat waits. Press Circle \u21B6 or Circle \u21B7 to start the loop.</p></details>'
  },
  {
    title: "Leave the loop in the direction you\u2019re rowing",
    copy: "You could turn toward the nearest sand and take a short dash. Try another move. In the sketch, the boat is on the right side of its loop, with its bow pointing up. Keep rowing up. The boat traces a straight line that brushes the loop at the very spot where you left it. That line is called a tangent. To try it on the lake, keep circling until Moss is nearly opposite you, then hold the heading your bow already has.",
    activity: "tangent",
    note: "Watch his boots in these two sketches of the next race. The tangent costs you a few more strokes. It also sends Moss farther along the bank in the direction he\u2019s already running. Take both exits out on the water. Which gives you more room to jump out?",
    extra: '<details class="field-detail"><summary>Which way do I point?</summary><p>In this picture your boat is to the right of the middle, circling upward. Row straight up for the tangent (0\xB0 on the heading control). Row right for the nearest shore (90\xB0). If you circle the other way, your tangent points down. Turn the whole picture in your mind if you leave from a different side of the lake.</p></details>'
  }
];
var strategyPages = [
  {
    title: "How did you get across from Moss?",
    copy: "Start both travelers on the right. Row around a small loop while Moss runs around the bank. Compare these two snapshots, each taken just as Moss reaches the top. In which one has your boat already passed the top of its own track?",
    activity: "laps",
    note: "On the quarter-size loop you row one quarter as far, and Moss runs four times as fast. You reach the top together. Switch to the fifth-size loop. Now you reach the top early and keep going. That extra bit of turn is how you work your way across from him.",
    extra: '<details class="field-detail"><summary>Try this with the oars</summary><p>Turn on Circles and Compass if you have them. Row out from the middle, stop just inside the dashed ring, then press a Circle button. Watch the star across from Moss. As your boat draws close to that moving star\u2019s line through the middle, you\u2019re nearly opposite him. The closer your loop is to the dashed ring, the longer this can take.</p><p>You can do this by eye, too. Look for the moment when Moss, the middle and the boat lie nearly on one straight line, in that order.</p></details>'
  },
  {
    title: "When should you leave the loop?",
    copy: "Picture the moment just before you\u2019re directly across from Moss. The middle of the lake lies almost between you. Turn your bow straight away from the middle and pull for the nearest sand. How much water did you save by starting your dash out here?",
    activity: "radial",
    note: "Measure the boat\u2019s trip in lake radii. You\u2019ve already covered 0.24 of the distance from the middle, so you have 1 \u2212 0.24 = 0.76 left. Moss covers four times that much while you row. That\u2019s 3.04 radii along the bank. Your landing is 3.08 radii from his boots. The little bit left over, 0.04, is your room to jump out!",
    extra: '<details class="field-detail"><summary>What if I leave sooner?</summary><p>Follow the dashed line out from your boat with your finger. That is your landing. If Moss is only 3 radii along the bank from it, he can be there before you finish the same 0.76-radius row. Wait for a wider gap or try a different exit.</p></details>'
  },
  {
    title: "Where does the challenge mark come from?",
    copy: "Imagine easing your loop closer and closer to the quarter-radius ring and leaving when Moss is opposite. Your last row gets close to three quarters of a radius. His run is half the shore, a distance of \u03C0 radii. At four times your speed he can cover only about three radii during that dash.",
    visual: '<div class="lesson-callout"><strong>Where would you draw your loop?</strong><p>Start closer to the middle and it\u2019s easier to get opposite Moss. Start farther out and there\u2019s less water left to cross. The edge of the little ring is where those two advantages meet.</p></div>',
    note: "A run of three radii falls just short of half the bank (\u03C0 radii, about 3.14). A faster Moss changes both trips. He covers more bank per stroke, and you need a smaller loop to get across from him. That leaves more water to row. The record races creep toward the speed where those two trips would tie.",
    extra: `<details class="field-detail"><summary>Work out the rule for any speed</summary>
    <p><b>Give the speed a name.</b> Write <i>k</i> for the number of lake radii Moss can run while you row one. In the race you just sketched, <i>k</i> was 4.</p>
    <p><b>Find the loop.</b> At 4\xD7, the matching loop has radius \xBC. At 5\xD7 it would need radius \u2155. For speed <i>k</i>, its radius is 1/<i>k</i>. Row just inside that loop to gain on Moss.</p>
    <p><b>Compare the last two trips.</b> Picture leaving from the matching ring exactly opposite Moss. Of the original 1 radius, you still have 1 \u2212 1/<i>k</i> to row. Moss can run <i>k</i> times that distance. That\u2019s <i>k</i> \u2212 1 radii. At 4\xD7, for instance, 4 \xD7 \xBE = 3.</p>
    <p>Moss needs \u03C0 radii to get halfway round. If <i>k</i> \u2212 1 &lt; \u03C0, he comes up short. Add 1 to both sides to get <strong><i>k</i> &lt; 1 + \u03C0</strong>. With a little room to spare, a launch just inside the ring and nearly opposite also works. At equality even the ideal dash ends in a tag. Chapter 6 uses this straight-dash limit for its record board.</p></details>`
  },
  {
    title: "What if you keep the bow pointing ahead?",
    copy: "Go back to the same little loop. At the moment of leaving, both exits start at the same spot and Moss is chasing from the same place. Run the nearest-bank sketch first. Watch where Moss stops when you land. Now choose the tangent and watch that same instant. Which finish would give you longer to climb out?",
    activity: "tangent",
    note: "The nearest bank saves strokes. The tangent sends the landing farther around in the direction Moss is chasing. Look at the last stretch of bank between Moss\u2019s square and the landing diamond. In this race the extra ground he has to cover buys you more time than the extra strokes cost.",
    extra: `<details class="field-detail"><summary>Try both headings on the water</summary><p>In the sketch the boat starts to the right of the middle, circling upward. A heading of 90\xB0 takes it to the nearest bank. A heading of 0\xB0 sends it along the tangent. If you leave from a different spot, turn those directions along with the map. Look at the bow just before you leave the loop. Pick a fixed heading that keeps it pointing that way.</p></details>
    <details class="field-detail"><summary>Why choose the tangent?</summary><p>Imagine starting right on the equal-turn ring. Compare two straight exits that take you outward. Slide the second landing a little farther around in the direction Moss is running. That adds a piece of bank to his run.</p><p>Trace the second route on a scrap of paper. Turn the paper about the middle until the two landings match. Now the two starting points are a short arc apart on the little ring. You could row that arc and then follow the first route. The straight route to the shared landing is shorter than that detour. So the extra rowing costs less time than rowing the little arc.</p><p>On the ring where your lap times match, rowing that little arc takes exactly as long as Moss needs to run the extra piece of bank. Every slide buys you time. Slide as far as you can while still heading outward from the start and your line just touches the ring. That\u2019s the tangent.</p></details>
    <details class="field-detail"><summary>How far can the idea go?</summary><p>In the classic pencil-and-paper puzzle, a runner can change direction too. The rower watches for a reversal and can switch to a mirror-image exit when they\u2019re opposite again. Always announcing one fixed landing would let the runner take a shortcut.</p><p>Starting from the middle, with perfect continuous steering on both sides, the escape limit is about 4.60334 times rowing speed. At the limit the two arrive together. Circle Lake\u2019s monster follows the boat in tiny time steps, and its record board uses the straight-dash mark.</p><p><a href="https://research.ibm.com/blog/ponder-this-may-2001">Read the full chase in IBM Research\u2019s puzzle</a></p></details>
    <details class="field-detail"><summary>Check the 4.60334 result with a triangle</summary>${tangentTriangle()}<p>Here\u2019s where the larger number comes from. Let <i>k</i> be the number of radii Moss can run while you row one. In the ideal starting picture, the boat and Moss are opposite. The boat is 1/<i>k</i> from the middle. Its tangent makes a square corner with that short radius. Join the middle to the landing and you have a right triangle whose longest side is 1.</p><p>Call the angle at the middle <i>b</i> radians. Moss, continuing around the bank, has half a lap plus the colored arc to run, or \u03C0 + <i>b</i> lake radii. For a tie, the boat\u2019s dash times <i>k</i> must equal that distance.</p><p>To check the number on a calculator, set it to radians. At angle <i>b</i>, two sides meet. Divide the shorter of those two sides by the longest side of the triangle. The answer is called the cosine of <i>b</i>. Here cos(<i>b</i>) = 1/<i>k</i>. The two short sides\u2019 squares add up to 1, so the dash measures \u221A(1 \u2212 1/<i>k</i>\xB2). Try <i>k</i> = 4.60334. The inverse cosine, arccos(1/<i>k</i>), gives <i>b</i> \u2248 1.352. Both \u03C0 + <i>b</i> and <i>k</i> times the dash come to about 4.493.</p></details>`
  }
];
var loopClue = {
  title: "Can the boat gain a little each lap?",
  copy: "Moss puts two acorns on his map, both on the right. One stands for his boots on the bank. The other stands for your boat on a little loop. Give the boat a shorter track and give Moss faster feet. Who will pass the top first?",
  activity: "laps",
  note: "These sketches use the four-bootprint race. Try both loop sizes. Then return to your own race and try circling close to the middle. Watch whether Moss gains on you or you gain on him. You can decide where to leave the loop."
};
function radialProofFigure() {
  const center = spot(0, 0), boat2 = spot(0.25, 0), landing = spot(1, 0);
  return lake(
    "An ideal start at four times rowing speed. Moss starts opposite the landing and must run a half-lap. The boat has a quarter of the lake radius behind it and three quarters to row.",
    arc(1, Math.PI, -Math.PI, clay) + `<circle cx="${cx}" cy="${cy}" r="${radius / 4}" fill="none" stroke="${ink}" stroke-dasharray="2 3"/>` + segment(center, boat2, ink, true) + segment(boat2, landing, ink) + mark(spot(1, Math.PI), clay, 5) + mark(boat2, ink, 5) + mark(landing, plum, 5) + key(60, clay, "Half-lap: \u03C0") + key(86, ink, "Row: \xBE") + key(112, plum, "Landing")
  );
}
var limitPages = [
  {
    title: "What does the mark on the bark measure?",
    copy: "Moss draws a line from the middle through your boat to the nearest bank. For this proof, that is your last dash. First you circle to get across from him. Then you follow the line straight out. We want to know which running speeds this plan can beat.",
    visual: exitFigure(false),
    note: "The sketch shows a 4\xD7 race. The boat is a circle, Moss a square and the landing a diamond. Count distance in lake radii and time in middle-to-bank rows. Your speed is 1. Call his speed k. If k is 4, Moss covers four radii in one rowing beat."
  },
  {
    title: "Where can the last dash begin?",
    copy: "Shrink a circle to one fourth of its width. Every piece of its rim shrinks to one fourth of its length. At 4\xD7, Moss and the boat therefore take equal time to go around if the boat\u2019s loop has radius \xBC.",
    note: "The same reasoning works for any speed k above 1. On a loop of radius 1/k the lap times match. Just inside it, your lap is shorter in time. Keep circling and you can get as close to opposite Moss as you need. For this plan, 1/k is the outer edge of the loops on which you can gain.",
    extra: '<details class="field-detail"><summary>Why can you get opposite him?</summary><p>Imagine a spoke from the middle to each traveler. On the matching ring, the spokes can sweep around at the same rate. On a smaller loop, your spoke turns faster even when Moss runs full speed in your direction. Keep rowing the same way. Each second your spoke gains the same minimum amount of turn. Given enough time it must point halfway around from his. If he turns back, the gap changes even faster.</p></details>'
  },
  {
    title: "Give the dash its best possible start",
    copy: "Suppose you could leave from that outer edge, exactly opposite Moss. You have 1 \u2212 1/k of a radius to row. He has half the bank, \u03C0 radii, to run. Leaving from farther inside adds water to your trip. Leaving less than halfway across from him gives him less bank to cover.",
    visual: radialProofFigure() + '<div class="lesson-callout"><p>While you row 1 \u2212 1/k, Moss can run k \xD7 (1 \u2212 1/k) = k \u2212 1.</p><p>At 4\xD7 this reads 4 \xD7 \xBE = 3. Half the shore is a little longer than that.</p></div>',
    note: "You need Moss to fall short, since a tie earns him a tag. That requires k \u2212 1 &lt; \u03C0. Adding 1 gives k &lt; 1 + \u03C0. At or above that mark, even this ideal start leaves enough time for him to tag a straight outward dash."
  },
  {
    title: "Can a real loop use that little bit of room?",
    copy: "Below the mark, the ideal dash leaves some bank uncovered. Call its length g. In radius units, g = \u03C0 \u2212 (k \u2212 1), a positive number. We can spend a little of this lead to get a starting position the boat can actually reach.",
    note: "Pick a loop just inside the matching ring. Circle until Moss is almost opposite, then dash out. Both changes cost a little of the lead. We can choose both small enough that some lead survives.",
    extra: '<details class="field-detail"><summary>Check both costs</summary><p>Move the launch inward by a positive distance d smaller than both 1/k and g/(3k). Rowing that extra d lets Moss run an extra k \xD7 d, less than g/3. Leave when his bank route is within g/3 of a half-lap. Your faster turning on the smaller loop lets you reach such a position.</p><p>Even together those costs use less than two thirds of g. Moss still has more than a third of g to run when you land. This proves a winning loop exists for every speed below the mark in the ideal geometry. The tangent exit changes the last trip and has its own limit.</p></details>'
  },
  {
    title: "Why is there always another race?",
    copy: "Imagine the space between your best speed and the mark as a strip of ribbon. After each win, fold the strip in half. Then fold what\u2019s left in half again. However many folds you count, half of a positive length is still positive.",
    visual: '<div class="lesson-callout"><strong>Gap to the mark</strong><p>Start with g. After one win the gap is g/2, then g/4, then g/8. After n wins you have halved g exactly n times. The remaining gap is g/(2\u207F).</p></div>',
    note: "Every finite round stays below 1 + \u03C0. The ideal sequence can go on forever, with a winning route still possible each time. On the actual record board the computer eventually runs out of digits for a smaller step. You can keep racing at that last speed."
  }
];

// src/app.ts
var $ = (id) => document.getElementById(id);
var svg = select("#lake");
var toolIds = ["paths", "ruler", "opposite", "safe", "inner", "replay-tool", "route-tool"];
var storageKey = "circle-lake-progress-v1";
var legacyStorageKey = "pi-lake-progress-v1";
function loadProgress() {
  const defaults = { tags: levels.map(() => 0), foundLoop: false, level: 0, completed: [], unlocked: ["paths", "replay-tool", "route-tool"], hand: "left", bestChallenge: null };
  try {
    const data = JSON.parse(localStorage.getItem(storageKey) ?? localStorage.getItem(legacyStorageKey) ?? "{}");
    return {
      tags: levels.map((_, i) => Array.isArray(data.tags) && Number.isInteger(data.tags[i]) ? Math.max(0, Math.min(2, data.tags[i])) : 0),
      foundLoop: data.foundLoop === true,
      level: Number.isInteger(data.level) && data.level >= 0 && data.level < levels.length ? data.level : 0,
      completed: Array.isArray(data.completed) ? data.completed.filter((n) => Number.isInteger(n) && Number(n) >= 0 && Number(n) < levels.length) : [],
      unlocked: Array.isArray(data.unlocked) ? [.../* @__PURE__ */ new Set(["paths", "replay-tool", "route-tool", ...data.unlocked.filter((id) => typeof id === "string" && toolIds.includes(id))])] : defaults.unlocked,
      hand: data.hand === "right" ? "right" : "left",
      bestChallenge: typeof data.bestChallenge === "number" && Number.isFinite(data.bestChallenge) && data.bestChallenge >= 4 && data.bestChallenge < 1 + Math.PI ? data.bestChallenge : null
    };
  } catch {
    return defaults;
  }
}
var progress = loadProgress();
function saveProgress() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(progress));
  } catch {
  }
}
function completeChapter(n) {
  if (!progress.completed.includes(n)) {
    progress.completed.push(n);
    saveProgress();
  }
  updateChapters();
}
function updateChapters() {
  const select2 = $("chapter-select");
  [...select2.options].forEach((o, i) => {
    o.textContent = o.textContent.replace(/^✓ /, "");
    if (progress.completed.includes(i)) o.textContent = "\u2713 " + o.textContent;
  });
  document.querySelectorAll("[data-chapter]").forEach((button) => {
    const n = Number(button.dataset.chapter);
    button.setAttribute("aria-current", String(n === progress.level));
    button.querySelector(".chapter-check").textContent = progress.completed.includes(n) ? "\u2713" : "\u203A";
    button.setAttribute("aria-label", `Chapter ${n + 1}: ${levels[n].title}${progress.completed.includes(n) ? ", complete" : ""}`);
  });
}
function updateTools() {
  toolIds.forEach((id) => {
    const button = $(id), unlocked = progress.unlocked.includes(id);
    button.classList.toggle("unlocked", unlocked);
    button.setAttribute("aria-label", `${button.title}${unlocked ? "" : ", locked; tap to discover"}`);
    button.dataset.unlocked = String(unlocked);
    if (id === "route-tool") button.hidden = !isFreeLevel();
  });
}
var level = progress.level;
var challengeSpeed = nextChallengeSpeed(progress.bestChallenge);
var monsterStart = Math.random() * Math.PI * 2;
var angle = null;
var running = false;
var finished = false;
var paused = false;
var hasShoreNotes = () => progress.tags[2] >= 2 || progress.completed.includes(2);
var hasStrategyNotes = () => progress.completed.some((n) => n >= 4);
var result = null;
var animation = null;
var free = { x: 0, y: 0, monster: monsterStart, outcome: null };
var waypoint = null;
var plannedPoints = [];
var routeIndex = 0;
var routeActive = false;
var preciseMode = null;
var isFreeLevel = () => level >= 3;
var currentSpeed = () => level === 5 ? challengeSpeed : levels[level].speed;
function storySpeed(speed) {
  const rounded = Number(speed.toFixed(2));
  return rounded === speed ? `${rounded}\xD7` : `about ${rounded}\xD7`;
}
var boatTrail = [];
var shoreTrail = [];
var lastFrame = 0;
var accumulator = 0;
var journalAnimation = null;
var toolOn = (id) => $(id).getAttribute("aria-pressed") === "true";
var freeElapsed = 0;
var frames = [];
var lastFrames = [];
var previousFrames = [];
var replayFrame = null;
var replayTimer = null;
var replayIndex = 0;
var previousBoatD = null;
var previousMonsterD = null;
var previousFrame = null;
var keys = /* @__PURE__ */ new Set();
var joystickVector = [0, 0];
var joystickPointer = null;
var touchDevice = matchMedia("(pointer: coarse)").matches || navigator.maxTouchPoints > 0;
var joystick = $("joystick");
var gamePanel = $("game-panel");
var dialog = $("journal");
var lessonDialog = $("tool-lesson");
var settings = $("settings");
var mobileMenu = $("mobile-menu");
var playGuide = $("play-guide");
var compactLayout = matchMedia("(max-width: 800px), (max-height: 540px) and (orientation: landscape), (max-width: 1050px) and (pointer: coarse)");
var status = $("status");
var steeringTipSeen = false;
function announce(message) {
  const region = $("announcements");
  if (region.textContent !== message) region.textContent = message;
}
function updateShoreClue() {
  const notice = $("race-notice");
  const clueAlreadyOffered = !notice.hidden && $("investigate").dataset.page === "pi" && !$("investigate").hidden;
  $("shore-clue").hidden = level !== 2 || !hasShoreNotes() || progress.completed.includes(2) || running || clueAlreadyOffered;
}
function showNotice(message, tone = "tip", heading = "") {
  status.textContent = message;
  if (heading) {
    const title = document.createElement("strong");
    title.textContent = heading;
    status.prepend(title);
  }
  const notice = $("race-notice");
  notice.dataset.tone = tone;
  notice.hidden = false;
  announce(heading ? heading + ". " + message : message);
  updateShoreClue();
}
function clearNotice() {
  $("race-notice").hidden = true;
  $("result-open").hidden = true;
  status.textContent = "";
  $("after").hidden = true;
  announce("");
  updateShoreClue();
}
function showMode(message = "") {
  const mode = $("mode-readout");
  mode.hidden = !message;
  if (mode.textContent !== message) mode.textContent = message;
}
function clearJoystick() {
  const pointer2 = joystickPointer;
  joystickVector = [0, 0];
  joystickPointer = null;
  if (pointer2 !== null && joystick.hasPointerCapture(pointer2)) joystick.releasePointerCapture(pointer2);
  joystick.querySelector(".joystick-knob").style.transform = "";
}
function updateRowControls() {
  const steering = isFreeLevel() && running;
  for (const button of document.querySelectorAll("#circle-controls button, .pad button, #heading-go")) button.disabled = !steering || paused;
  $("circle-controls").hidden = !steering;
  $("steering-controls").hidden = !steering;
  $("steer-zone").hidden = !(touchDevice && steering);
  $("steer-zone").classList.toggle("is-paused", paused);
  gamePanel.classList.toggle("touch-steering", touchDevice && steering);
  gamePanel.classList.toggle("right-stick", touchDevice && progress.hand === "right");
}
function pauseForReading() {
  if (running && isFreeLevel() && !paused) $("pause").click();
}
var reduced = matchMedia("(prefers-reduced-motion: reduce)");
var map = (p) => [300 + p[0] * 210, 300 + p[1] * 210];
var xy = (a2, r = 1) => map(point2(a2, r));
var g = svg.append("g");
g.append("circle").attr("cx", 300).attr("cy", 300).attr("r", 250).attr("fill", "#dbe7d7");
g.append("circle").attr("cx", 300).attr("cy", 300).attr("r", 228).attr("fill", "#c6d9c4");
g.append("circle").attr("cx", 300).attr("cy", 300).attr("r", 216).attr("fill", "#eadbb8");
g.append("circle").attr("cx", 300).attr("cy", 300).attr("r", 210).attr("fill", "#9bcfc9").attr("stroke", "#f7f1d7").attr("stroke-width", 4);
g.append("circle").attr("cx", 300).attr("cy", 300).attr("r", 192).attr("fill", "none").attr("stroke", "#c9e7dc").attr("stroke-width", 1).attr("stroke-dasharray", "2 9");
var details = g.append("g").attr("fill", "none").attr("stroke", "#cbe7db").attr("stroke-width", 2).attr("opacity", 0.8);
[[185, 220], [370, 185], [205, 365], [380, 365], [270, 145]].forEach(([x2, y2]) => details.append("path").attr("d", `M${x2 - 13},${y2} q13,-6 26,0`));
var pathLayer = g.append("g").attr("class", "map-traces").attr("fill", "none").attr("stroke-linecap", "round").attr("pointer-events", "none");
var previousPath = pathLayer.append("path").attr("class", "previous-trace").attr("stroke", "#895b9b").attr("stroke-width", 3).attr("stroke-dasharray", "8 4 2 4");
var previousMonster = pathLayer.append("path").attr("stroke", "#bd769f").attr("stroke-width", 3).attr("stroke-dasharray", "2 5");
var boatPath = pathLayer.append("path").attr("class", "boat-trace").attr("stroke", "#fffae9").attr("stroke-width", 3);
var monsterPath = pathLayer.append("path").attr("class", "monster-trace").attr("stroke", "#a95c40").attr("stroke-width", 3.5).attr("stroke-dasharray", "2 6");
var inner = g.append("circle").attr("cx", 300).attr("cy", 300).attr("r", 52.5).attr("fill", "none").attr("stroke", "#315e4d").attr("stroke-width", 2).attr("stroke-dasharray", "4 6").attr("opacity", 0.65);
var compareCircle = g.append("circle").attr("cx", 300).attr("cy", 300).attr("fill", "none").attr("stroke", "#9b698d").attr("stroke-width", 2).attr("stroke-dasharray", "2 5");
var safeBandRadius = 228;
var safeLayer = g.append("g").attr("class", "safe-band").attr("fill", "none").attr("pointer-events", "none");
safeLayer.append("circle").attr("cx", 300).attr("cy", 300).attr("r", safeBandRadius).attr("stroke", "#a56857").attr("stroke-width", 3).attr("stroke-dasharray", "2 5");
var greenBanks = safeLayer.append("path").attr("stroke", "#19724f").attr("stroke-width", 7);
var guideLayer = g.append("g").attr("fill", "none").attr("stroke", "#365f52").attr("stroke-width", 2).attr("stroke-dasharray", "5 5").attr("pointer-events", "none");
var rulerBoat = guideLayer.append("line");
var rulerMonster = guideLayer.append("path");
var rulerTicks = guideLayer.append("g").attr("stroke-dasharray", "none");
var plannedLayer = g.append("g").attr("class", "planned-route").attr("aria-hidden", "true").attr("pointer-events", "none");
var plannedLine = plannedLayer.append("path").attr("fill", "none").attr("stroke", "#704b8d").attr("stroke-width", 3).attr("stroke-dasharray", "5 5");
var plannedMarkers = plannedLayer.append("g");
var target = g.append("g").attr("aria-hidden", "true");
target.append("circle").attr("r", 13).attr("fill", "#fff8dc").attr("stroke", "#c98b63").attr("stroke-width", 2);
target.append("path").attr("d", "M-5 0H5 M0 -5V5").attr("stroke", "#bc805c").attr("stroke-width", 2);
var compass = g.append("g").attr("class", "map-compass").attr("pointer-events", "none");
var oppositeLine = compass.append("line").attr("class", "compass-line").attr("stroke", "#856320").attr("stroke-width", 2.5).attr("stroke-dasharray", "9 4 2 4");
var starStem = compass.append("line").attr("stroke", "#856320").attr("stroke-width", 1.5);
var oppositeMark = compass.append("g").attr("class", "compass-star").attr("aria-hidden", "true");
oppositeMark.append("circle").attr("r", 10).attr("fill", "#fff0b5").attr("stroke", "#88692f").attr("stroke-width", 1.5);
oppositeMark.append("text").attr("text-anchor", "middle").attr("y", 4.5).attr("fill", "#74541b").attr("font-size", 14).text("\u2605");
target.raise();
var boat = g.append("g").attr("class", "boat-sprite").attr("aria-hidden", "true");
var boatFacing = boat.append("g").attr("class", "boat-facing");
boatFacing.append("ellipse").attr("cy", 4).attr("rx", 24).attr("ry", 31).attr("fill", "#6faea9").attr("opacity", 0.35);
var oars = boatFacing.selectAll(".oar").data([-1, 1]).join("g").attr("class", "oar");
oars.append("path").attr("d", (d) => `M${d * 11},2 L${d * 32},8`).attr("stroke", "#795940").attr("stroke-width", 2.5).attr("stroke-linecap", "round");
oars.append("path").attr("d", (d) => `M${d * 30},7 L${d * 38},10`).attr("stroke", "#d4a56d").attr("stroke-width", 5).attr("stroke-linecap", "round");
boatFacing.append("path").attr("d", "M0,-28 Q17,-21 16,1 Q15,21 0,27 Q-15,21 -16,1 Q-17,-21 0,-28Z").attr("fill", "#a66f4a").attr("stroke", "#78583e").attr("stroke-width", 2);
boatFacing.append("path").attr("d", "M0,-21 Q11,-16 11,1 Q11,16 0,21 Q-11,16 -11,1 Q-11,-16 0,-21Z").attr("fill", "#d6ae7e");
boatFacing.append("path").attr("d", "M-11,-7 Q0,-4 11,-7 M-11,9 Q0,12 11,9").attr("fill", "none").attr("stroke", "#8c6246").attr("stroke-width", 2.5);
boatFacing.append("circle").attr("class", "boat-passenger").attr("cy", 1).attr("r", 5.5).attr("fill", "#eed0a5").attr("stroke", "#956e50").attr("stroke-width", 1);
boatFacing.append("path").attr("class", "boat-passenger").attr("d", "M-6,7 Q0,3 6,7 L7,13 Q0,16 -7,13Z").attr("fill", "#547f70");
var monster = g.append("g").attr("class", "monster-sprite").attr("aria-hidden", "true");
monster.append("ellipse").attr("cy", 18).attr("rx", 23).attr("ry", 5).attr("fill", "#758970").attr("opacity", 0.35);
var monsterFacing = monster.append("g").attr("class", "monster-facing");
var feet = monsterFacing.selectAll(".monster-foot").data([-1, 1]).join("g").attr("class", "monster-foot");
feet.append("path").attr("d", (d) => `M${d * 8},9 L${d * 9},19 Q${d * 10},23 ${d * 16},22 Q${d * 20},21 ${d * 18},18 L${d * 13},15 L${d * 13},9Z`).attr("fill", "#a96650").attr("stroke", "#895542").attr("stroke-width", 1.5).attr("stroke-linejoin", "round");
var monsterBody = monsterFacing.append("g").attr("class", "monster-body");
monsterBody.append("path").attr("d", "M-21,12 Q-23,-4 -15,-12 L-13,-22 L-5,-16 Q0,-19 6,-16 L14,-22 L16,-11 Q23,-2 20,12 Q0,20 -21,12Z").attr("fill", "#c98665").attr("stroke", "#a96650").attr("stroke-width", 2);
monsterBody.append("ellipse").attr("cx", 2).attr("cy", 7).attr("rx", 10).attr("ry", 6).attr("fill", "#e6aa86").attr("opacity", 0.65);
monsterBody.selectAll(".eye").data([-6, 8]).join("circle").attr("cx", (d) => d).attr("cy", -4).attr("r", 2).attr("fill", "#4e473b");
monsterBody.append("path").attr("d", "M-2,3 Q2,7 6,3").attr("fill", "none").attr("stroke", "#714f40").attr("stroke-width", 1.5).attr("stroke-linecap", "round");
monsterBody.append("circle").attr("cx", -12).attr("cy", 3).attr("r", 2.5).attr("fill", "#e8a48e").attr("opacity", 0.8);
var runner = g.append("g").attr("class", "victory-runner").attr("aria-hidden", "true").attr("display", "none").attr("pointer-events", "none");
var runnerBody = runner.append("g");
runnerBody.append("circle").attr("cy", -12).attr("r", 5).attr("fill", "#eed0a5").attr("stroke", "#956e50");
runnerBody.append("path").attr("d", "M-5,-6 Q0,-9 5,-6 L7,4 L-7,4Z").attr("fill", "#547f70").attr("stroke", "#315e4d");
runnerBody.append("path").attr("d", "M-5,-3 L-11,3 M5,-3 L11,1").attr("stroke", "#956e50").attr("stroke-width", 3).attr("stroke-linecap", "round");
var runnerLegs = runnerBody.selectAll(".runner-leg").data([-1, 1]).join("line").attr("class", "runner-leg").attr("x1", (d) => d * 3).attr("y1", 3).attr("x2", (d) => d * 5).attr("y2", 12).attr("stroke", "#76563f").attr("stroke-width", 3).attr("stroke-linecap", "round");
var victoryTimer = null;
function stopVictory() {
  victoryTimer?.stop();
  victoryTimer = null;
  runner.attr("display", "none");
  boatFacing.selectAll(".boat-passenger").attr("display", null);
}
function playVictory() {
  stopVictory();
  const last = frames[frames.length - 1];
  if (!last) return;
  const landing = Math.atan2(last.y, last.x), startMonster = last.m, chase = signedAngle(startMonster, landing);
  runner.attr("display", null);
  boatFacing.selectAll(".boat-passenger").attr("display", "none");
  const draw = (t) => {
    const distance = 1 + 0.27 * t, p = xy(landing, distance);
    runner.attr("transform", `translate(${p[0]},${p[1]})`);
    const stride = reduced.matches ? 0 : Math.sin(t * Math.PI * 10);
    runnerLegs.attr("x2", (d) => d * 5 + stride * d * 5).attr("y2", (d) => 12 - Math.max(0, d * stride) * 4);
    feet.attr("transform", (d) => `translate(${d * stride * 3},${Math.max(0, d * stride) * -3})`);
    pos(monster, xy(startMonster + chase * Math.min(1, t * 0.7)));
  };
  if (reduced.matches) {
    draw(1);
    return;
  }
  draw(0);
  victoryTimer = timer((elapsed) => {
    const t = Math.min(1, elapsed / 2200);
    draw(t);
    if (t === 1) {
      victoryTimer?.stop();
      victoryTimer = null;
    }
  });
}
var boatHeading = -Math.PI / 2;
var monsterFacingRight = 1;
var hit = g.append("rect").attr("class", "lake-hit").attr("x", 0).attr("y", 0).attr("width", 600).attr("height", 600).attr("fill", "transparent").attr("aria-hidden", "true");
var line2 = line();
function pos(sel, p) {
  sel.attr("transform", `translate(${p[0]},${p[1]})`);
}
function arcPath(turn, fraction = 1) {
  return shoreTrace([monsterStart, monsterStart + turn * fraction]);
}
function sampledFrames(data, count = data.length) {
  const end = Math.min(data.length, Math.max(0, count));
  if (end < 2) return data.slice(0, end);
  const stride = Math.max(1, Math.ceil((end - 1) / 500)), result2 = [];
  for (let i = 0; i < end - 1; i += stride) result2.push(data[i]);
  result2.push(data[end - 1]);
  return result2;
}
function render(t = 0) {
  const isFree = isFreeLevel();
  const outcome = result;
  const bp = replayFrame ? map([replayFrame.x, replayFrame.y]) : isFree ? map([free.x, free.y]) : xy(angle ?? 0, outcome ? Math.min(1, t) : 0);
  const replayProgress = replayFrame && lastFrames.length > 1 ? replayIndex / (lastFrames.length - 1) : t;
  const mt = outcome ? Math.min(1, replayProgress / (outcome.monsterTime || 1)) : 0;
  const ma = replayFrame ? replayFrame.m : isFree ? free.monster : monsterStart + (outcome?.turn || 0) * mt;
  const current = replayFrame ?? (isFree ? { x: free.x, y: free.y, m: free.monster, time: freeElapsed } : null);
  const prior = replayFrame ? lastFrames[Math.max(0, replayIndex - 1)] : isFree ? previousFrame && { x: previousFrame.x, y: previousFrame.y, m: previousFrame.monster } : null;
  let dx = 0, dy = 0, monsterTurn = 0;
  if (current && prior) {
    dx = current.x - prior.x;
    dy = current.y - prior.y;
    monsterTurn = signedAngle(prior.m, current.m);
  } else if (!isFree && angle !== null && (outcome || !running)) {
    dx = Math.cos(angle);
    dy = Math.sin(angle);
    monsterTurn = outcome && t < outcome.monsterTime ? outcome.turn : 0;
  }
  const movingBoat = replayFrame ? Math.hypot(dx, dy) > 1e-8 : isFree ? running && !paused && Math.hypot(dx, dy) > 1e-8 : running && !!outcome;
  const movingMonster = replayFrame ? Math.abs(monsterTurn) > 1e-8 : isFree ? running && !paused && Math.abs(monsterTurn) > 1e-8 : running && !!outcome && t < outcome.monsterTime && Math.abs(outcome.turn) > 1e-8;
  if (Math.hypot(dx, dy) > 1e-8) boatHeading = Math.atan2(dy, dx);
  if (Math.abs(monsterTurn) > 1e-8) {
    const horizontal = -Math.sin(ma) * monsterTurn;
    if (Math.abs(horizontal) > 1e-8) monsterFacingRight = horizontal > 0 ? 1 : -1;
  }
  const motionTime = replayFrame?.time ?? (isFree ? freeElapsed : t);
  const stroke = !reduced.matches && movingBoat ? Math.sin(motionTime * Math.PI * 6) : 0;
  const stride = !reduced.matches && movingMonster ? Math.sin(motionTime * Math.PI * 12) : 0;
  pos(boat, bp);
  boat.attr("transform", `translate(${bp[0]},${bp[1]}) scale(1.3)`);
  boatFacing.attr("transform", `rotate(${boatHeading * 180 / Math.PI + 90})`);
  oars.attr("transform", (d) => `rotate(${d * stroke * 25} ${d * 11} 2)`);
  pos(monster, xy(ma));
  monsterFacing.attr("transform", `scale(${monsterFacingRight},1)`);
  feet.attr("transform", (d) => `translate(${d * stride * 3},${Math.max(0, d * stride) * -3})`);
  monsterBody.attr("transform", `translate(0,${-Math.abs(stride) * 1.5})`);
  const targetPoint = !isFree && angle !== null ? xy(angle) : null;
  target.attr("display", targetPoint ? null : "none");
  if (targetPoint) pos(target, targetPoint);
  const planning = isFree && toolOn("route-tool");
  svg.classed("can-aim", !running && !finished && (!isFree || planning));
  plannedLayer.attr("display", planning && (!running || routeActive) && !finished && !replayFrame ? null : "none");
  const firstPoint = running ? routeIndex : 0;
  const ahead = plannedPoints.slice(firstPoint);
  const planStart = running ? bp : [300, 300];
  plannedLine.attr("d", ahead.length ? line2([planStart, ...ahead.map(map)]) : null);
  const marks = plannedMarkers.selectAll("g").data(ahead).join((enter) => {
    const mark2 = enter.append("g");
    mark2.append("circle").attr("r", 10).attr("fill", "#f9f5e8").attr("stroke", "#704b8d").attr("stroke-width", 2);
    mark2.append("text").attr("text-anchor", "middle").attr("dy", "0.35em").attr("font-size", 10).attr("font-weight", "bold").attr("fill", "#563a6b");
    return mark2;
  });
  marks.attr("transform", (p) => `translate(${map(p)[0]},${map(p)[1]})`).select("text").text((_p, i) => String(firstPoint + i + 1));
  $("route-panel").hidden = !planning || running || finished;
  const show = toolOn("paths");
  const compare = toolOn("replay-tool") && $("compare-prev").getAttribute("aria-pressed") === "true" && previousFrames.length > 1;
  previousPath.attr("display", compare ? null : "none").attr("d", previousBoatD);
  previousMonster.attr("display", compare ? null : "none").attr("d", previousMonsterD);
  const preview = !isFree && !outcome && angle !== null;
  const replayPath = isFree && replayFrame ? sampledFrames(lastFrames, replayIndex + 1) : null;
  boatPath.attr("opacity", preview ? 0.55 : 1).attr("display", show && (isFree ? boatTrail.length > 1 : !!outcome || preview) ? null : "none").attr("d", isFree ? line2(replayPath ? replayPath.map((f) => map([f.x, f.y])) : boatTrail.map(map)) : line2([[300, 300], preview ? xy(angle) : bp]));
  monsterPath.attr("opacity", preview ? 0.55 : 1).attr("display", show && (isFree ? shoreTrail.length > 1 : !!outcome || preview) ? null : "none").attr("d", isFree ? shoreTrace(replayFrame ? lastFrames.slice(0, replayIndex + 1).map((f) => f.m) : shoreTrail) : arcPath(outcome?.turn ?? signedAngle(monsterStart, angle ?? monsterStart), preview ? 1 : mt));
  const opp = toolOn("opposite"), op = xy(ma + Math.PI), monsterPoint = xy(ma);
  compass.attr("display", opp ? null : "none");
  pathLayer.classed("with-guides", opp || toolOn("safe") || toolOn("ruler") || toolOn("inner"));
  oppositeLine.attr("x1", monsterPoint[0]).attr("y1", monsterPoint[1]).attr("x2", op[0]).attr("y2", op[1]);
  const star = xy(ma + Math.PI, 1.18);
  starStem.attr("x1", op[0]).attr("y1", op[1]).attr("x2", star[0]).attr("y2", star[1]);
  pos(oppositeMark, star);
  const bx = (bp[0] - 300) / 210, by = (bp[1] - 300) / 210, radius2 = Math.hypot(bx, by);
  const desiredAngle = isFree ? waypoint ? Math.atan2(waypoint[1], waypoint[0]) : radius2 > 1e-8 ? Math.atan2(by, bx) : ma + Math.PI : angle ?? ma + Math.PI;
  const metrics = directEscape(isFree ? bx : 0, isFree ? by : 0, isFree ? ma : monsterStart, desiredAngle, currentSpeed());
  inner.attr("r", 210 / currentSpeed()).attr("display", toolOn("inner") ? null : "none");
  const rawCircle = Number($("inner-radius").value), comparison = Math.min(1, Math.max(0.01, Number.isFinite(rawCircle) ? rawCircle : 0.25));
  const compareRing = toolOn("inner") && $("inner-panel").open;
  const ringsOverlap = Math.abs(comparison - 1 / currentSpeed()) <= 2e-3;
  compareCircle.attr("r", comparison * 210).attr("display", compareRing && !ringsOverlap ? null : "none");
  $("inner-panel").hidden = !toolOn("inner");
  const safe = toolOn("safe");
  safeLayer.attr("display", safe ? null : "none");
  if (safe) {
    const samples = 240, step = 2 * Math.PI / samples;
    let start = -1, greenCount = 0, arcs = "";
    for (let i = 0; i <= samples; i++) {
      const green = i < samples && directEscape(isFree ? bx : 0, isFree ? by : 0, isFree ? ma : monsterStart, (i + 0.5) * step, currentSpeed()).safe;
      if (green) {
        greenCount++;
        if (start < 0) start = i;
      } else if (start >= 0) {
        arcs += shoreTrace([start * step, i * step], 300, 300, safeBandRadius);
        start = -1;
      }
    }
    greenBanks.attr("d", arcs);
    $("safe-reading").classList.toggle("no-green", greenCount === 0);
    $("safe-reading").textContent = greenCount ? "Dash to the solid band" : "No safe dash marked";
  }
  const dest = xy(desiredAngle), showRuler = toolOn("ruler");
  rulerBoat.attr("display", showRuler ? null : "none").attr("x1", isFree ? bp[0] : 300).attr("y1", isFree ? bp[1] : 300).attr("x2", dest[0]).attr("y2", dest[1]);
  const rulerStartMonster = isFree ? ma : monsterStart, arcTurn = signedAngle(rulerStartMonster, desiredAngle), arcPts = range(0, 41).map((i) => xy(rulerStartMonster + arcTurn * i / 40, 0.965));
  rulerMonster.attr("display", showRuler ? null : "none").attr("d", line2(arcPts));
  const boatStart = isFree ? [bx, by] : [0, 0], boatDest = point2(desiredAngle);
  const boatTickPoints = range(1, Math.ceil(metrics.boatDistance)).map((i) => map([boatStart[0] + (boatDest[0] - boatStart[0]) * i / metrics.boatDistance, boatStart[1] + (boatDest[1] - boatStart[1]) * i / metrics.boatDistance]));
  rulerTicks.selectAll("circle").data(boatTickPoints).join("circle").attr("cx", (p) => p[0]).attr("cy", (p) => p[1]).attr("r", 4).attr("fill", "#f9f5e8");
  const tickAngles = range(1, Math.floor(Math.abs(arcTurn)) + 1).map((i) => rulerStartMonster + Math.sign(arcTurn) * i);
  rulerTicks.attr("display", showRuler ? null : "none").selectAll("line").data(tickAngles).join("line").attr("x1", (a2) => xy(a2, 0.945)[0]).attr("y1", (a2) => xy(a2, 0.945)[1]).attr("x2", (a2) => xy(a2, 0.985)[0]).attr("y2", (a2) => xy(a2, 0.985)[1]);
  $("ruler-reading").hidden = !showRuler;
  $("safe-reading").hidden = !safe;
  $("tool-readout").hidden = !showRuler && !safe;
  if (showRuler) $("ruler-reading").textContent = `Lake radii \xB7 boat ${metrics.boatDistance.toFixed(2)} \xB7 Moss ${metrics.monsterDistance.toFixed(2)}`;
  if (compareRing) $("ring-reading").textContent = `Equal-lap radius ${Number((1 / currentSpeed()).toFixed(3))}. ${ringsOverlap ? "Your loop lies on the dashed ring at this scale." : `Your loop measures ${(2 * Math.PI * comparison).toFixed(2)} lake radii around.`}`;
  $("replay-panel").hidden = !toolOn("replay-tool") || running || lastFrames.length < 2;
}
function updateRecord() {
  $("challenge-record").hidden = level !== 5;
  if (level !== 5) return;
  const best = progress.bestChallenge;
  $("record-summary").textContent = best === null ? "Lake record" : "Best escape \xB7 " + storySpeed(best);
  $("record-speeds").textContent = `This race ${challengeSpeed}\xD7 \xB7 Best ${best === null ? "\u2014" : best + "\xD7"} \xB7 Challenge mark 1 + \u03C0 (about 4.14\xD7)`;
}
function update() {
  const l = levels[level], isFree = isFreeLevel(), speed = currentSpeed(), shownSpeed = Number(speed.toFixed(2)) === speed ? String(speed) : "\u2248" + Number(speed.toFixed(2));
  svg.attr("aria-label", isFree ? "Lake. Start rowing to steer. Plan route lets you add points before rowing." : "Lake. Tap a bank or use left and right arrows to choose a landing.");
  $("chapter-label").textContent = `CHAPTER 0${level + 1}`;
  $("speed-label").textContent = `MONSTER SPEED \xB7 ${shownSpeed}\xD7`;
  $("speed-comparison").innerHTML = `<strong>While you row from the middle to the bank\u2026</strong><div><span>\u{1F6A3} Boat</span><span class="speed-track"><i style="width:${100 / (1 + Math.PI)}%"></i></span><b>1 lake radius</b></div><div><span>\u{1F463} Moss</span><span class="speed-track monster-speed"><i style="width:${speed / (1 + Math.PI) * 100}%"></i></span><b>${shownSpeed} radii</b></div><small>One radius is the distance from the middle to the bank.</small>`;
  $("speed-reminder").textContent = `Moss ${shownSpeed}\xD7`;
  updateRecord();
  $("chapter-title").textContent = l.title;
  $("chapter-hook").textContent = l.hook;
  $("chapter-reading-label").textContent = level === 5 ? "Read the story and lake record" : "Read the chapter story";
  $("chapter-copy").textContent = l.copy;
  $("chapter-invitation").textContent = l.invitation;
  $("current-chapter").textContent = `${level + 1}. ${l.title}`;
  $("story-toggle").setAttribute("aria-label", `Chapter ${level + 1} story: ${l.title}`);
  $("instructions").textContent = isFree ? touchDevice ? "Start rowing, then drag the stick to steer. Let go to stop." : "Start rowing, then hold the arrow keys or direction buttons to steer." : touchDevice ? "Tap a landing on the bank, then start rowing." : "Click the bank, or focus the lake and press Left or Right. Then start rowing.";
  $("guide-controls").textContent = isFree ? "Start rowing and steer with the touch stick or arrow keys. Row a little way from the middle first to use either Circle button. More steering has direction buttons and exact headings." : "Tap the bank to place your flag. With a keyboard, focus the lake and press Left or Right. Press Start rowing to go straight to your flag. In chapters 4\u20136 you can steer as you row.";
  renderJournalMenu();
  updateRowControls();
  updateTools();
  $("chapter-select").value = String(level);
  render();
}
function reset() {
  animation?.stop();
  replayTimer?.stop();
  stopVictory();
  running = false;
  finished = false;
  paused = false;
  preciseMode = null;
  plannedPoints = [];
  routeIndex = 0;
  routeActive = false;
  waypoint = null;
  replayFrame = null;
  frames = [];
  freeElapsed = 0;
  previousFrame = null;
  result = null;
  angle = null;
  keys.clear();
  clearJoystick();
  if (level === 5) challengeSpeed = nextChallengeSpeed(progress.bestChallenge);
  boatHeading = -Math.PI / 2;
  monsterFacingRight = 1;
  monsterStart = Math.random() * 2 * Math.PI;
  free = { x: 0, y: 0, monster: monsterStart, outcome: null };
  boatTrail = [[0, 0]];
  shoreTrail = [monsterStart];
  $("launch").hidden = false;
  $("launch").setAttribute("aria-label", "Start rowing");
  $("launch").disabled = false;
  $("launch").textContent = "Start rowing";
  $("pause").hidden = true;
  $("pause").textContent = "Pause";
  $("reset").hidden = true;
  $("investigate").hidden = true;
  clearNotice();
  showMode();
  updateSteeringStatus();
  updateReplay();
  updateRouteStatus();
  update();
}
function showIntro() {
  if (running && !isFreeLevel()) return;
  pauseForReading();
  $("chapter-intro").hidden = false;
  gamePanel.hidden = true;
  $("intro-continue").focus();
}
function changeLevel(n) {
  if (n !== level) {
    $("route-tool").setAttribute("aria-pressed", "false");
    lastFrames = [];
    previousFrames = [];
    previousBoatD = null;
    previousMonsterD = null;
  }
  level = n;
  progress.level = n;
  saveProgress();
  $("chapter-reading").open = false;
  reset();
  updateChapters();
  showIntro();
}
function setDestination(a2) {
  if (running || finished) return;
  replayTimer?.stop();
  replayFrame = null;
  angle = (a2 + Math.PI * 2) % (Math.PI * 2);
  $("reset").hidden = false;
  clearNotice();
  announce("Landing marked. Ready to row.");
  render();
}
function pointerTarget(event) {
  const [x2, y2] = pointer(event, svg.node()), dx = (x2 - 300) / 210, dy = (y2 - 300) / 210, r = Math.hypot(dx, dy);
  if (isFreeLevel()) {
    if (!running && !finished && toolOn("route-tool")) addRoutePoint(r > 1 ? [dx / r, dy / r] : [dx, dy]);
  } else if (r > 0.15) setDestination(Math.atan2(dy, dx));
}
hit.on("click", pointerTarget);
var keyMap = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right" };
window.addEventListener("keydown", (event) => {
  const k2 = keyMap[event.key];
  if (!k2 || event.altKey || event.ctrlKey || event.metaKey || document.querySelector("dialog[open]")) return;
  const target2 = event.target;
  if (target2?.closest('input,select,textarea,[contenteditable="true"]')) return;
  if (isFreeLevel() && running && !paused && !$("game-panel").hidden) {
    event.preventDefault();
    steerManually();
    keys.add(k2);
  } else if (target2 === svg.node() && !isFreeLevel() && !running && !finished && (k2 === "left" || k2 === "right")) {
    event.preventDefault();
    setDestination((angle ?? monsterStart) + (k2 === "left" ? -1 : 1) * Math.PI / 36);
  }
});
window.addEventListener("keyup", (e) => {
  if (keyMap[e.key]) keys.delete(keyMap[e.key]);
});
window.addEventListener("blur", () => {
  keys.clear();
  clearJoystick();
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    keys.clear();
    clearJoystick();
    pauseForReading();
  }
});
matchMedia("(orientation: landscape)").addEventListener("change", () => {
  keys.clear();
  clearJoystick();
});
function steerManually() {
  cancelRoute();
  preciseMode = null;
  updateSteeringStatus();
  if ($("race-notice").dataset.tone === "steering") clearNotice();
}
joystick.addEventListener("pointerdown", (e) => {
  if (!running || paused || joystickPointer !== null || e.button !== 0) return;
  e.preventDefault();
  joystickPointer = e.pointerId;
  joystick.setPointerCapture(e.pointerId);
  steerManually();
  keys.clear();
  moveJoystick(e);
});
function moveJoystick(e) {
  if (e.pointerId !== joystickPointer) return;
  const box = joystick.getBoundingClientRect();
  const dx = e.clientX - (box.left + box.width / 2), dy = e.clientY - (box.top + box.height / 2);
  const distance = Math.hypot(dx, dy);
  const amount = Math.min(distance, box.width * 0.32);
  joystickVector = distance > box.width * 0.1 ? [dx / distance, dy / distance] : [0, 0];
  const knob = joystick.querySelector(".joystick-knob");
  knob.style.transform = distance ? `translate(${dx / distance * amount}px,${dy / distance * amount}px)` : "";
}
joystick.addEventListener("pointermove", moveJoystick);
["pointerup", "pointercancel", "lostpointercapture"].forEach((type) => joystick.addEventListener(type, (e) => {
  if (e.pointerId === joystickPointer) clearJoystick();
}));
document.querySelectorAll("[data-move]").forEach((button) => {
  const release = () => keys.delete(button.dataset.move);
  button.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    if (!running || paused) return;
    steerManually();
    keys.add(button.dataset.move);
    button.setPointerCapture(e.pointerId);
  });
  button.addEventListener("pointerup", release);
  button.addEventListener("pointercancel", release);
  button.addEventListener("lostpointercapture", release);
  button.addEventListener("keydown", (e) => {
    if ((e.key === " " || e.key === "Enter") && running && !paused) {
      e.preventDefault();
      steerManually();
      keys.add(button.dataset.move);
    }
  });
  button.addEventListener("keyup", release);
  button.addEventListener("blur", release);
});
$("chapter-select").addEventListener("change", (e) => changeLevel(Number(e.target.value)));
$("reset").addEventListener("click", () => {
  reset();
  $("launch").focus({ preventScroll: true });
});
$("notice-dismiss").addEventListener("click", () => {
  const canReview = finished && !$("after").hidden && $("investigate").dataset.page !== "pi";
  if (canReview) {
    $("race-notice").hidden = true;
    $("result-open").hidden = false;
    announce("");
    $("result-open").focus({ preventScroll: true });
    return;
  }
  clearNotice();
  if (!$("shore-clue").hidden) $("shore-clue").focus({ preventScroll: true });
  else if (!running) $("launch").focus({ preventScroll: true });
  else $(isFreeLevel() ? "pause" : "lake").focus({ preventScroll: true });
});
$("result-open").addEventListener("click", () => {
  $("result-open").hidden = true;
  $("race-notice").hidden = false;
  announce(status.innerText);
  $("notice-dismiss").focus({ preventScroll: true });
});
function activateTool(id) {
  $(id).setAttribute("aria-pressed", "true");
  render(finished ? 1 : 0);
}
function unlockTool(id) {
  if (!progress.unlocked.includes(id)) progress.unlocked.push(id);
  saveProgress();
  updateTools();
  activateTool(id);
  lessonDialog.close();
}
function offerTool(id) {
  const lesson = lessons[id];
  if (!lesson) return;
  pauseForReading();
  const content = $("lesson-content");
  $("lesson-title").textContent = $(id).title;
  content.innerHTML = `<p>${lesson.intro}</p><div class="actions"><button class="primary" id="lesson-start">Start the short lesson \u2192</button><button class="secondary" id="lesson-later">Maybe later</button></div>`;
  $("lesson-later").onclick = () => lessonDialog.close();
  $("lesson-start").onclick = () => {
    content.innerHTML = `<p class="lesson-reading">${lesson.reading}</p>${lesson.visual ?? ""}<fieldset class="lesson-question"><legend>${lesson.question}</legend>${lesson.choices.map((choice, i) => `<label><input type="radio" name="lesson-answer" value="${i}"> ${choice}</label>`).join("")}</fieldset><p id="lesson-feedback" role="status"></p><button class="primary" id="lesson-check">Check my answer</button>`;
    $("lesson-check").onclick = () => {
      const selected = content.querySelector('input[name="lesson-answer"]:checked');
      const feedback = $("lesson-feedback");
      if (!selected) {
        feedback.textContent = "Choose an answer first.";
        return;
      }
      if (Number(selected.value) !== lesson.correct) {
        feedback.textContent = `Not quite. ${lesson.feedback} Try again!`;
        return;
      }
      feedback.textContent = "That\u2019s it! Your tool is ready.";
      const button = $("lesson-check");
      button.textContent = "Unlock and use tool \u2726";
      button.onclick = () => unlockTool(id);
    };
  };
  lessonDialog.showModal();
}
$("lesson-close").addEventListener("click", () => lessonDialog.close());
toolIds.forEach((id) => $(id).addEventListener("click", () => {
  if (!progress.unlocked.includes(id)) {
    offerTool(id);
    return;
  }
  const el = $(id);
  el.setAttribute("aria-pressed", String(!toolOn(id)));
  if (id === "route-tool" && !toolOn(id)) {
    cancelRoute();
    plannedPoints = [];
    routeIndex = 0;
    updateRouteStatus();
  }
  if (id === "replay-tool" && !toolOn(id)) {
    replayTimer?.stop();
    replayFrame = null;
  }
  render(finished ? 1 : 0);
}));
$("story-toggle").addEventListener("click", showIntro);
$("intro-continue").addEventListener("click", () => {
  $("chapter-intro").hidden = true;
  gamePanel.hidden = false;
  window.scrollTo(0, 0);
  $(running && isFreeLevel() ? "pause" : "launch").focus({ preventScroll: true });
});
levels.forEach((entry, i) => {
  $("chapter-select").add(new Option(`0${i + 1} \xB7 ${entry.title} \xB7 ${i === 5 ? "4\xD7 and rising" : entry.speed + "\xD7"}`, String(i)));
  const button = document.createElement("button");
  button.className = "chapter-choice";
  button.dataset.chapter = String(i);
  button.innerHTML = `<span class="chapter-number">0${i + 1}</span><span>${entry.title}<small>${i === 5 ? "4\xD7 and rising" : entry.speed + "\xD7 monster"}</small></span><span class="chapter-check"></span>`;
  button.addEventListener("click", () => {
    mobileMenu.close();
    changeLevel(i);
  });
  $("chapter-list").append(button);
});
document.querySelectorAll('input[name="hand"]').forEach((input) => {
  input.checked = input.value === progress.hand;
  input.addEventListener("change", () => {
    progress.hand = input.value === "right" ? "right" : "left";
    clearJoystick();
    updateRowControls();
    saveProgress();
  });
});
$("settings-open").addEventListener("click", () => {
  pauseForReading();
  settings.showModal();
});
$("settings-close").addEventListener("click", () => settings.close());
$("unlock-all").addEventListener("click", () => {
  progress.unlocked = [...toolIds];
  saveProgress();
  updateTools();
  $("unlock-status").textContent = "All tools are unlocked.";
});
var sidebar = $("adventure-sidebar");
function arrangeMenu() {
  mobileMenu.close();
  if (compactLayout.matches) $("mobile-menu-content").append(sidebar);
  else document.querySelector("main").prepend(sidebar);
}
arrangeMenu();
compactLayout.addEventListener("change", arrangeMenu);
for (const [section, title] of [["chapters", "Chapters"], ["tools", "Explorer\u2019s tools"]]) {
  $(section + "-open").addEventListener("click", () => {
    pauseForReading();
    mobileMenu.dataset.section = section;
    $("mobile-menu-title").textContent = title;
    $(section === "chapters" ? "chapter-menu" : "tool-menu").open = true;
    mobileMenu.showModal();
  });
}
$("mobile-menu-close").addEventListener("click", () => mobileMenu.close());
for (const id of ["guide-open", "intro-guide"]) $(id).addEventListener("click", () => {
  pauseForReading();
  playGuide.showModal();
});
for (const id of ["play-guide-close", "play-guide-done"]) $(id).addEventListener("click", () => playGuide.close());
function updateRouteStatus(message) {
  const status2 = $("route-status");
  if (!status2) return;
  const count = plannedPoints.length;
  if (running) {
    if (message || routeActive) showMode(message ?? `Following point ${Math.min(routeIndex + 1, count)} of ${count}.`);
  } else {
    status2.textContent = message ?? (count ? `${count} ${count === 1 ? "point" : "points"} planned.` : "Tap the water to add your first point.");
  }
  for (const id of ["route-undo", "route-clear", "route-add", "route-x", "route-y"]) $(id).disabled = running || finished;
}
function addRoutePoint(p) {
  if (running || finished || !isFreeLevel() || !toolOn("route-tool")) return;
  if (plannedPoints.length >= 100) {
    updateRouteStatus("This route has 100 points. Undo or clear points to change it.");
    return;
  }
  plannedPoints.push(p);
  updateRouteStatus();
  render();
}
function cancelRoute() {
  if (routeActive) {
    routeActive = false;
    updateRouteStatus("Manual steering took over.");
  }
  waypoint = null;
}
$("route-undo").addEventListener("click", () => {
  if (running || finished) return;
  plannedPoints.pop();
  updateRouteStatus();
  render();
});
$("route-clear").addEventListener("click", () => {
  if (running || finished) return;
  plannedPoints = [];
  updateRouteStatus();
  render();
});
$("route-add").addEventListener("click", () => {
  const x2 = $("route-x"), y2 = $("route-y"), a2 = Number(x2.value), b = Number(y2.value);
  if (!x2.value.trim() || !y2.value.trim() || !Number.isFinite(a2) || !Number.isFinite(b) || Math.hypot(a2, b) > 1) {
    updateRouteStatus("Enter a point in or on the lake, using coordinates between \u22121 and 1.");
    return;
  }
  addRoutePoint([a2, b]);
});
function updateSteeringStatus() {
  const mode = preciseMode;
  $("orbit-left").setAttribute("aria-pressed", String(mode?.kind === "orbit" && mode.sign === -1));
  $("orbit-right").setAttribute("aria-pressed", String(mode?.kind === "orbit" && mode.sign === 1));
  if (!running || paused) return;
  const message = mode?.kind === "heading" ? `Heading ${Number(mode.angle.toFixed(1))}\xB0` : mode?.kind === "orbit" ? `Circling ${mode.sign === 1 ? "clockwise" : "counterclockwise"}` : "";
  showMode(message);
}
function setSteering(mode) {
  preciseMode = mode;
  cancelRoute();
  keys.clear();
  clearJoystick();
  clearNotice();
  updateSteeringStatus();
  announce($("mode-readout").textContent);
}
$("heading-go").addEventListener("click", () => {
  if (!running || paused) return;
  const field = $("heading"), value = Number(field.value);
  if (!field.value.trim() || !Number.isFinite(value)) {
    showNotice("Enter a heading in degrees.");
    return;
  }
  setSteering({ kind: "heading", angle: (value % 360 + 360) % 360 });
});
for (const [id, sign2] of [["orbit-left", -1], ["orbit-right", 1]]) $(id).addEventListener("click", () => {
  if (!running || paused) return;
  const radius2 = Math.hypot(free.x, free.y);
  if (radius2 < 0.02) {
    showNotice("Row a little way from the middle first.", "steering");
    return;
  }
  setSteering({ kind: "orbit", sign: sign2, radius: radius2 });
});
$("steering-stop").addEventListener("click", () => {
  if (!running || paused) return;
  steerManually();
  keys.clear();
  clearJoystick();
  showMode("Oars still. Moss is still running.");
  announce("Oars still. Moss is still running.");
});
function finish(won) {
  const previousTags = progress.tags[level];
  progress.tags[level] = won ? 0 : Math.min(2, previousTags + 1);
  const newClue = !won && previousTags === 1;
  if (newClue && isFreeLevel()) progress.foundLoop = true;
  if (won && level === 5) progress.bestChallenge = Math.max(progress.bestChallenge ?? 0, challengeSpeed);
  saveProgress();
  if (won) completeChapter(level);
  preciseMode = null;
  animation?.stop();
  running = false;
  finished = true;
  paused = false;
  keys.clear();
  clearJoystick();
  updateRowControls();
  updateSteeringStatus();
  showMode();
  $("pause").hidden = true;
  $("reset").hidden = true;
  if (!isFreeLevel() && result && angle !== null) {
    const dest = angle, start = monsterStart, out = result;
    frames = range(101).map((i) => {
      const t = i / 100, p = point2(dest, t);
      return { x: p[0], y: p[1], m: start + out.turn * Math.min(1, t / (out.monsterTime || 1)), time: t };
    });
  }
  previousFrames = lastFrames;
  previousBoatD = line2(sampledFrames(previousFrames).map((f) => map([f.x, f.y])));
  previousMonsterD = shoreTrace(previousFrames.map((f) => f.m));
  lastFrames = frames.slice();
  updateReplay();
  $("launch").hidden = false;
  $("launch").setAttribute("aria-label", "Try again");
  $("launch").textContent = "Try again";
  $("launch").disabled = false;
  const suggestions = ["ruler", "opposite", "pi", "loops", "loops", "inner"];
  let notePage = "";
  if (newClue && (level !== 2 || !progress.completed.includes(2))) notePage = suggestions[level];
  else if (won && level < 2) notePage = "paths";
  else if (won && level === 4) notePage = "strategy";
  else if (won && level === 5) notePage = "limit";
  const noteLabels = { paths: "Compare the paths", pi: "Open shore map", loops: "Compare two small loops", strategy: "Why do the two exits work?", limit: "Why is there always another race?" };
  const toolName = { ruler: "Ruler", opposite: "Compass", inner: "Circles" };
  const notes = $("investigate");
  notes.hidden = !notePage;
  notes.dataset.page = notePage;
  notes.textContent = lessons[notePage] ? (progress.unlocked.includes(notePage) ? "Use " : "Discover ") + toolName[notePage] : noteLabels[notePage] ?? "";
  notes.className = notePage && !won ? "primary" : "secondary";
  $("next").hidden = !(won && level < 5);
  $("victory-replay").hidden = !won;
  $("after").hidden = !notePage && !won;
  if (won) {
    const message = level === 5 ? `You escaped at ${storySpeed(challengeSpeed)}! Next race: ${storySpeed(nextChallengeSpeed(progress.bestChallenge))}.` : escapeLines[level];
    showNotice(message, "win");
  } else if (notePage === "pi") {
    showNotice("Follow Moss\u2019s trail.", "clue", "The shore map is ready");
  } else if (notePage) {
    const questions = ["Whose trip changes when you move your flag?", "What happens where the two ways round meet?", "", "Who passes the same tree first on a smaller loop?", "Where are his boots when you leave the loop?", "How does a faster Moss change the size of your loop?"];
    showNotice(questions[level], "clue", "Tagged again. Try a clue?");
  } else {
    const message = level === 2 && previousTags === 0 ? "Try a different landing. How far around the bank can you send Moss?" : "Moss reached your landing spot first.";
    showNotice(message, "result", "Tagged at the bank");
  }
  renderJournalMenu();
  updateRecord();
  render(1);
  if (won) playVictory();
}
function updateReplay() {
  const available = lastFrames.length > 1;
  $("replay-play").disabled = !available || running;
  $("compare-prev").disabled = previousFrames.length < 2 || running;
  $("replay-time").disabled = !available || running;
  $("replay-time").value = "0";
  $("replay-label").textContent = available ? "Inspect your last attempt." : "Finish an attempt to replay it.";
}
function seekReplay(fraction) {
  if (!lastFrames.length || running) return;
  stopVictory();
  const index = Math.min(lastFrames.length - 1, Math.max(0, Math.round(fraction * (lastFrames.length - 1))));
  replayIndex = index;
  replayFrame = lastFrames[index];
  $("replay-time").value = String(Math.round(1e3 * index / (lastFrames.length - 1)));
  $("replay-label").textContent = `Last attempt \xB7 ${replayFrame.time.toFixed(2)} time units`;
  render(index / (lastFrames.length - 1));
}
$("replay-time").addEventListener("input", (e) => {
  replayTimer?.stop();
  seekReplay(Number(e.target.value) / 1e3);
});
$("compare-prev").addEventListener("click", () => {
  const el = $("compare-prev");
  el.setAttribute("aria-pressed", String(el.getAttribute("aria-pressed") !== "true"));
  render(finished ? 1 : 0);
});
$("inner-panel").addEventListener("toggle", () => render(finished ? 1 : 0));
$("inner-radius").addEventListener("input", () => render(finished ? 1 : 0));
$("replay-play").addEventListener("click", () => {
  if (!lastFrames.length || running) return;
  replayTimer?.stop();
  const duration = Math.max(300, lastFrames[lastFrames.length - 1].time * 2700);
  seekReplay(0);
  replayTimer = timer((elapsed) => {
    seekReplay(Math.min(1, elapsed / duration));
    if (elapsed >= duration) replayTimer?.stop();
  });
});
function tickFree() {
  const dt = 1 / 120;
  let dx = Number(keys.has("right")) - Number(keys.has("left")), dy = Number(keys.has("down")) - Number(keys.has("up"));
  if (!dx && !dy && Math.hypot(...joystickVector) > 0) {
    [dx, dy] = joystickVector;
  }
  if (!dx && !dy && preciseMode?.kind === "heading") {
    const a2 = preciseMode.angle * Math.PI / 180;
    dx = Math.sin(a2);
    dy = -Math.cos(a2);
  }
  if (!dx && !dy && preciseMode?.kind === "orbit") {
    const r = preciseMode.radius, a2 = Math.atan2(free.y, free.x), b = a2 + preciseMode.sign * dt / r;
    dx = (r * Math.cos(b) - free.x) / dt;
    dy = (r * Math.sin(b) - free.y) / dt;
  }
  if (routeActive) {
    while (routeIndex < plannedPoints.length && Math.hypot(plannedPoints[routeIndex][0] - free.x, plannedPoints[routeIndex][1] - free.y) < 1e-8) {
      routeIndex++;
      updateRouteStatus();
    }
    if (routeIndex >= plannedPoints.length) {
      routeActive = false;
      waypoint = null;
      updateRouteStatus("Route complete. Your boat is still on the water. Take the oars.");
    } else waypoint = plannedPoints[routeIndex];
  }
  if (!dx && !dy && routeActive && waypoint) {
    dx = waypoint[0] - free.x;
    dy = waypoint[1] - free.y;
    const distance = Math.hypot(dx, dy);
    if (distance < 1e-8) {
      waypoint = null;
      dx = dy = 0;
    } else {
      const factor = Math.min(1 / distance, 1 / dt);
      dx *= factor;
      dy *= factor;
    }
  }
  previousFrame = free;
  free = stepFree(free, [dx, dy], currentSpeed(), dt);
  freeElapsed += dt;
  frames.push({ x: free.x, y: free.y, m: free.monster, time: freeElapsed });
  boatTrail.push([free.x, free.y]);
  shoreTrail.push(free.monster);
  if (boatTrail.length > 241) {
    boatTrail.shift();
    shoreTrail.shift();
  }
  if (free.outcome) finish(free.outcome === "escaped");
}
function startFree() {
  replayTimer?.stop();
  replayFrame = null;
  running = true;
  routeIndex = 0;
  routeActive = toolOn("route-tool") && plannedPoints.length > 0;
  clearNotice();
  updateRouteStatus();
  updateRowControls();
  updateReplay();
  frames = [{ x: 0, y: 0, m: free.monster, time: 0 }];
  freeElapsed = 0;
  lastFrame = 0;
  accumulator = 0;
  $("launch").hidden = true;
  $("pause").hidden = false;
  $("reset").hidden = false;
  $("pause").focus({ preventScroll: true });
  if (!routeActive && !steeringTipSeen) {
    steeringTipSeen = true;
    showNotice(touchDevice ? "Drag the stick to row. Let go to stop." : "Hold the arrow keys or direction buttons to row.", "steering");
  }
  render();
  animation = timer((elapsed) => {
    if (paused) {
      lastFrame = elapsed;
      return;
    }
    if (!lastFrame) lastFrame = elapsed;
    accumulator += Math.min((elapsed - lastFrame) / 2700, 0.05);
    lastFrame = elapsed;
    while (accumulator >= 1 / 120 && running) {
      tickFree();
      accumulator -= 1 / 120;
    }
    if (running) render();
  });
}
$("pause").addEventListener("click", () => {
  if (!running || !isFreeLevel()) return;
  paused = !paused;
  keys.clear();
  clearJoystick();
  if (paused) {
    preciseMode = null;
    waypoint = null;
    updateSteeringStatus();
  }
  updateRowControls();
  $("pause").textContent = paused ? "Resume" : "Pause";
  showMode(paused ? "Paused" : "");
  if (!paused) updateRouteStatus();
  announce(paused ? "Race paused." : "Race resumed.");
});
$("launch").addEventListener("click", () => {
  if (finished) {
    reset();
    return;
  }
  if (running) return;
  if (isFreeLevel()) {
    startFree();
    return;
  }
  if (angle === null) {
    showNotice(touchDevice ? "Choose a landing spot on the bank first." : "Choose a landing spot on the bank. Click the lake or focus it and press Left or Right.");
    return;
  }
  replayTimer?.stop();
  replayFrame = null;
  result = race(monsterStart, angle, currentSpeed());
  running = true;
  clearNotice();
  updateReplay();
  $("reset").hidden = true;
  $("launch").disabled = true;
  announce("Rowing to your landing.");
  const duration = reduced.matches ? 0 : 2700;
  if (!duration) {
    finish(result.escaped);
    return;
  }
  animation = timer((elapsed) => {
    render(Math.min(1, elapsed / duration));
    if (elapsed >= duration) finish(result.escaped);
  });
});
$("victory-replay").addEventListener("click", () => {
  replayTimer?.stop();
  replayFrame = null;
  render(1);
  if (!compactLayout.matches) $("lake").scrollIntoView({ block: "nearest" });
  playVictory();
});
$("next").addEventListener("click", () => changeLevel(Math.min(level + 1, 5)));
function readJournal(page) {
  if (running && !isFreeLevel()) return;
  pauseForReading();
  if (page) openExperiment(page);
  else journalContents();
  dialog.showModal();
}
$("journal-open-field").addEventListener("click", () => readJournal());
$("shore-clue").addEventListener("click", () => readJournal("pi"));
$("investigate").addEventListener("click", () => {
  const page = $("investigate").dataset.page;
  if (!lessons[page]) {
    readJournal(page);
    return;
  }
  if (progress.unlocked.includes(page)) {
    activateTool(page);
    announce("Tool ready for your next trip.");
  } else offerTool(page);
});
$("sketch-open").addEventListener("click", () => {
  openExperiment("sketch");
  dialog.showModal();
});
$("journal-close").addEventListener("click", () => dialog.close());
$("journal-done").addEventListener("click", () => dialog.close());
dialog.addEventListener("close", () => journalAnimation?.stop());
$("journal-back").addEventListener("click", journalContents);
function journalEntries() {
  const entries = [["paths", "How can a slower boat win?"], ["cord", "Measure a turn with a piece of cord"]];
  if (hasShoreNotes()) entries.push(["pi", "What do the footprints tell us?"]);
  if (progress.foundLoop || hasStrategyNotes()) entries.push(["loops", "Compare two small loops"], ["sketch", "A sand map for chapter 5"]);
  if (hasStrategyNotes()) entries.push(["strategy", "Why do the two exits work?"]);
  if (level === 5 || progress.completed.includes(5)) entries.push(["limit", "The proof behind the record board"]);
  return entries;
}
function renderJournalMenu() {
  $("sketch-open").hidden = level !== 4 || !progress.foundLoop;
  const nav = $("journal-entries");
  nav.replaceChildren(...journalEntries().map(([page, title]) => {
    const button = document.createElement("button");
    button.dataset.entry = page;
    button.textContent = title;
    button.onclick = () => readJournal(page);
    return button;
  }));
}
function journalContents() {
  journalAnimation?.stop();
  $("journal-title").textContent = "Which page shall we unfold?";
  $("journal-copy").textContent = "Your map has room for the things you\u2019ve tried out on the water. Pick a page to look more closely.";
  $("journal-back").hidden = true;
  const entries = journalEntries();
  const exp = $("experiment");
  exp.innerHTML = entries.map(([page, title]) => `<div class="journal-card"><button data-page="${page}">${title} \u2192</button></div>`).join("");
  if (level === 2 && !hasShoreNotes()) exp.insertAdjacentHTML("beforeend", "<p>After two tags, look here for a map of Moss\u2019s footprints.</p>");
  exp.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => openExperiment(b.dataset.page)));
}
function openExperiment(page) {
  journalAnimation?.stop();
  $("journal-back").hidden = false;
  const exp = $("experiment");
  if (page === "paths") {
    const distance = result ? Math.abs(result.turn) : Math.PI;
    $("journal-title").textContent = "How can a slower boat win?";
    $("journal-copy").textContent = result ? "These are the routes to the landing you just picked. Your oars took you straight across the water. Moss\u2019s boots had to follow the bend of the bank." : "Imagine a straight race from the middle to a landing across from Moss. Let\u2019s lay the two paths side by side as if they were pieces of string.";
    exp.innerHTML = '<svg class="math-figure" viewBox="0 0 500 140" role="img" aria-label="Boat distance and monster shore distance compared"></svg><p class="math-note"></p><button class="secondary replay">\u21BB Replay comparison</button>';
    exp.querySelector("p").textContent = `Your trip measures one lake radius. Moss\u2019s whole route to the landing measures ${distance.toFixed(2)} radii. ${result ? `In your one beat of rowing he could cover ${currentSpeed()} radii. ${result.escaped ? "His route was longer than that. You had time to step out first." : "He could cover the whole route by the time you landed."}` : "If Moss runs twice as fast as you row, he covers two radii in the time you cover one. Check his strip. Would two radii get him all the way there?"}`;
    const fig = select(exp.querySelector("svg"));
    const draw = () => {
      journalAnimation?.stop();
      fig.selectAll("*").remove();
      const bars = [];
      [[1, "Boat", "#5d9e94"], [distance, "Monster", "#c98665"]].forEach(([len, label, color], i) => {
        fig.append("text").attr("x", 10).attr("y", 43 + i * 55).attr("fill", "#34594a").attr("font-size", 14).text(String(label));
        const bar = fig.append("rect").attr("x", 90).attr("y", 26 + i * 55).attr("height", 20).attr("rx", 10).attr("fill", String(color)).attr("width", reduced.matches ? Number(len) * 110 : 0);
        bars.push({ bar, length: Number(len) * 110 });
      });
      if (!reduced.matches) journalAnimation = timer((elapsed) => {
        const t = Math.min(1, elapsed / 1200);
        bars.forEach(({ bar, length }) => bar.attr("width", length * t));
        if (t === 1) journalAnimation?.stop();
      });
    };
    exp.querySelector(".replay").onclick = draw;
    draw();
  } else if (page === "cord" || page === "loops") {
    showFieldPage(page === "cord" ? cordPage : loopClue);
  } else if (page === "limit" || page === "sketch" || page === "pi" && hasShoreNotes() || page === "strategy" && hasStrategyNotes()) {
    showInvestigation(page);
  }
}
function showFieldPage(page) {
  journalAnimation?.stop();
  $("journal-title").textContent = page.title;
  $("journal-copy").textContent = page.copy;
  $("experiment").innerHTML = `${page.visual ?? ""}<div id="field-activity"></div><p class="math-note">${page.note}</p>${page.extra ?? ""}`;
  if (page.activity === "cord") setUpCord();
  if (page.activity === "laps") setUpLaps();
  if (page.activity === "unwrap") setUpRibbon();
  if (page.activity === "radial" || page.activity === "tangent") setUpExits(page.activity === "tangent");
}
function setUpLaps() {
  const activity = $("field-activity");
  activity.innerHTML = '<div id="lap-map"></div><div class="field-choices" role="group" aria-label="Boat\u2019s loop"><button class="small" data-loop="0.25">Quarter-size loop</button><button class="small" data-loop="0.2">Fifth-size loop</button></div><p class="field-caption" role="status"></p>';
  const buttons = activity.querySelectorAll("[data-loop]");
  function choose(radius2) {
    $("lap-map").innerHTML = loopFigure(radius2);
    activity.querySelector(".field-caption").textContent = radius2 === 0.25 ? "Moss and the boat reach the top together." : "Moss reaches the top. Your boat has passed it.";
    buttons.forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.loop) === radius2)));
  }
  buttons.forEach((b) => b.onclick = () => choose(Number(b.dataset.loop)));
  choose(0.25);
}
function setUpCord() {
  const activity = $("field-activity");
  const lengths = [1, 2, 3, Math.PI];
  const captions = [
    "One cord along the bank opens the oars by one radian.",
    "Lay down a second cord. The oars now span two radians.",
    "Three cords take you almost halfway around. Look for the bit of bank still left before you face the other way.",
    "A half-turn takes three whole cords and a little piece of a fourth. That turn measures \u03C0 radians, about 3.14."
  ];
  activity.innerHTML = `<div id="cord-map"></div><div class="field-choices" role="group" aria-label="Length to lay along the bank">${["1 cord", "2 cords", "3 cords", "Half-turn"].map((label, i) => `<button class="small" data-cord="${i}">${label}</button>`).join("")}</div><p class="field-caption" role="status"></p>`;
  const buttons = activity.querySelectorAll("[data-cord]");
  function layCord(index) {
    $("cord-map").innerHTML = cordFigure(lengths[index]);
    activity.querySelector(".field-caption").textContent = captions[index];
    buttons.forEach((button, i) => button.setAttribute("aria-pressed", String(i === index)));
  }
  buttons.forEach((button, i) => button.onclick = () => layCord(i));
  layCord(0);
}
function setUpRibbon() {
  const curve = select(".unwrap-curve"), length = Math.PI * 75;
  function shape(t) {
    const bend = Math.PI * (1 - t);
    return line2(range(101).map((i) => {
      const u = i / 100;
      if (bend < 1e-6) return [100 + length * u, 103];
      const a2 = bend * (u - 0.5);
      return [100 + length / bend * (Math.sin(a2) + Math.sin(bend / 2)), 103 + length / bend * (Math.cos(bend / 2) - Math.cos(a2))];
    }));
  }
  function draw() {
    journalAnimation?.stop();
    curve.attr("d", shape(reduced.matches ? 1 : 0));
    if (!reduced.matches) journalAnimation = timer((elapsed) => {
      const t = Math.min(1, elapsed / 2600);
      curve.attr("d", shape(t));
      if (t === 1) journalAnimation?.stop();
    });
  }
  $("replay-unwrap").onclick = draw;
  draw();
}
function setUpExits(compare) {
  const activity = $("field-activity");
  activity.innerHTML = `<div id="exit-map"></div><div class="field-choices">${compare ? '<div role="group" aria-label="Choose an exit"><button id="exit-radial" class="small">Nearest bank</button> <button id="exit-tangent" class="small">Tangent</button></div>' : ""}<button id="exit-replay" class="small">\u21BB Replay dash</button></div><p class="field-caption" role="status"></p>`;
  function draw(tangent) {
    journalAnimation?.stop();
    $("exit-map").innerHTML = exitFigure(tangent);
    activity.querySelector(".field-caption").textContent = tangent ? "Tangent exit. You row about 0.97 radius. When you land, Moss still has about 0.53 radius to run along the bank." : "Nearest bank. You row 0.76 radius. When you land, Moss has only 0.04 radius left to run.";
    const tracks = Array.from(activity.querySelectorAll(".exit-track"), (group) => {
      const path2 = group.querySelector("path");
      return { path: path2, dot: group.querySelector(".traveler"), length: path2.getTotalLength() };
    });
    function position(t) {
      for (const { path: path2, dot, length } of tracks) {
        path2.style.strokeDasharray = `${length * t} ${length + 1}`;
        const p = path2.getPointAtLength(length * t);
        dot.setAttribute("transform", `translate(${p.x},${p.y})`);
      }
    }
    function replay() {
      journalAnimation?.stop();
      position(reduced.matches ? 1 : 0);
      const duration = (tangent ? Math.sqrt(1 - exitRadius ** 2) : 1 - exitRadius) * 2600;
      if (!reduced.matches) journalAnimation = timer((elapsed) => {
        const t = Math.min(1, elapsed / duration);
        position(t);
        if (t === 1) journalAnimation?.stop();
      });
    }
    if (compare) {
      $("exit-radial").setAttribute("aria-pressed", String(!tangent));
      $("exit-tangent").setAttribute("aria-pressed", String(tangent));
    }
    $("exit-replay").onclick = replay;
    replay();
  }
  if (compare) {
    $("exit-radial").onclick = () => draw(false);
    $("exit-tangent").onclick = () => draw(true);
  }
  draw(compare);
}
function showInvestigation(kind) {
  const guide = {
    limit: { pages: limitPages, title: "THE RECORD BOARD", target: 5, action: "Try the record race \u2192" },
    pi: { pages: piPages, title: "THE SHORE MAP", target: 3, action: "Try the steering boat \u2192" },
    sketch: { pages: routeSketch, title: "THE SAND MAP", target: 4, action: "Try it in chapter 5 \u2192" },
    strategy: { pages: strategyPages, title: "THE TWO EXITS", target: 5, action: "Try the record race \u2192" }
  }[kind];
  const { pages } = guide;
  const shore = kind === "pi";
  function turn(index) {
    showFieldPage(pages[index]);
    const last = index === pages.length - 1;
    const exp = $("experiment");
    exp.insertAdjacentHTML("afterbegin", `<p class="lesson-step">${guide.title} \xB7 ${index + 1} OF ${pages.length}</p>`);
    const finalLabel = level === guide.target ? "Back to the lake \u2192" : guide.action;
    exp.insertAdjacentHTML("beforeend", `<div class="actions field-navigation"><button class="secondary" id="${kind}-prev" ${index === 0 ? "disabled" : ""}>\u2190 Back</button><button class="primary" id="${last && shore ? "try-steering" : kind + "-next"}">${last ? finalLabel : "Next \u2192"}</button></div>`);
    $(kind + "-prev").onclick = () => turn(index - 1);
    if (last && shore) {
      completeChapter(2);
      updateShoreClue();
    }
    $(last && shore ? "try-steering" : kind + "-next").onclick = () => {
      if (!last) {
        turn(index + 1);
        return;
      }
      dialog.close();
      if (level !== guide.target) changeLevel(guide.target);
      else if (!$("chapter-intro").hidden) $("intro-continue").click();
    };
    if (dialog.open) {
      $("journal-title").focus({ preventScroll: true });
      dialog.scrollTop = 0;
    }
  }
  turn(0);
}
$("steering-controls").open = !touchDevice && !compactLayout.matches;
reset();
updateChapters();
document.documentElement.dataset.gameReady = "true";
